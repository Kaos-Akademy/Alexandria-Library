package gutenberg

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func internetArchiveTextURLs(identifier string) []string {
	id := strings.TrimSpace(identifier)
	return []string{
		fmt.Sprintf("https://archive.org/download/%s/%s_djvu.txt", id, id),
		fmt.Sprintf("https://archive.org/stream/%s/%s_djvu.txt", id, id),
		fmt.Sprintf("https://archive.org/download/%s/%s_text.pdf", id, id),
	}
}

type iaMetadata struct {
	Files []struct {
		Name string `json:"name"`
	} `json:"files"`
}

func resolveInternetArchivePlainTextURL(identifier string) (string, error) {
	id := strings.TrimSpace(identifier)
	if id == "" {
		return "", fmt.Errorf("internet archive identifier is empty")
	}
	client := &http.Client{Timeout: 120 * time.Second}
	metaURL := fmt.Sprintf("https://archive.org/metadata/%s", id)
	resp, err := client.Get(metaURL)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusOK {
		var meta iaMetadata
		if err := json.NewDecoder(resp.Body).Decode(&meta); err == nil {
			for _, f := range meta.Files {
				name := f.Name
				if strings.HasSuffix(strings.ToLower(name), "_djvu.txt") {
					return fmt.Sprintf("https://archive.org/download/%s/%s", id, name), nil
				}
			}
		}
	}
	return "", fmt.Errorf("IA %q: no *_djvu.txt in metadata", id)
}

// DownloadInternetArchivePlainText tries IA metadata, then common plain-text paths.
func DownloadInternetArchivePlainText(identifier, destPath string) error {
	if strings.TrimSpace(identifier) == "" {
		return fmt.Errorf("internet archive identifier is empty")
	}
	if err := os.MkdirAll(filepath.Dir(destPath), 0755); err != nil {
		return err
	}
	tryURLs := []string{}
	if u, err := resolveInternetArchivePlainTextURL(identifier); err == nil {
		tryURLs = append(tryURLs, u)
	}
	tryURLs = append(tryURLs, internetArchiveTextURLs(identifier)...)
	client := &http.Client{Timeout: 300 * time.Second}
	var lastErr error
	for _, u := range tryURLs {
		resp, err := client.Get(u)
		if err != nil {
			lastErr = err
			continue
		}
		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			lastErr = fmt.Errorf("%s: %s", u, resp.Status)
			continue
		}
		f, err := os.Create(destPath)
		if err != nil {
			resp.Body.Close()
			return err
		}
		_, copyErr := io.Copy(f, resp.Body)
		closeErr := f.Close()
		resp.Body.Close()
		if copyErr != nil {
			return copyErr
		}
		if closeErr != nil {
			return closeErr
		}
		return nil
	}
	if lastErr != nil {
		return fmt.Errorf("IA %q: tried all URLs: %w", identifier, lastErr)
	}
	return fmt.Errorf("IA %q: no download URLs", identifier)
}

// DownloadManifestSource writes pg<id>-source.txt for one manifest entry.
func DownloadManifestSource(entry ManifestEntry, destPath string) error {
	if id := strings.TrimSpace(entry.InternetArchiveID); id != "" {
		return DownloadInternetArchivePlainText(id, destPath)
	}
	if entry.GutenbergID <= 0 {
		return fmt.Errorf("entry %q has no gutenberg_id or internet_archive_id", entry.Title)
	}
	return DownloadGutenbergPlainText(entry.GutenbergID, destPath)
}