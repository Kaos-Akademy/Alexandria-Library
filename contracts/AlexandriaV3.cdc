// The Alexandria Library V3 — Preserving All Human Knowledge
//
// The ancient Library of Alexandria held nearly all human knowledge of the ancient world.
// When it burned, centuries of irreplaceable thought vanished overnight.
// We are building the version that cannot burn.
//
// This contract is a permanent, censorship-resistant archive on the Flow blockchain.
// No server can be taken down. No corporation can put it behind a paywall.
// Every scientific paper uploaded is one a student can read without a $40 paywall.
// Knowledge belongs to everyone, forever.
//
// Written by: @NoahOverflow  |  License: MIT

access(all)
contract AlexandriaV3 {

    // Entitlements
    access(all) entitlement LibrarianActions
    access(all) entitlement AdminActions
    access(all) entitlement UserActions

    // Events
    access(all) event ContractInitialized()
    access(all) event DocumentAdded(id: String, title: String, contentType: String)
    access(all) event DocumentRemoved(id: String, contentType: String)
    access(all) event SectionAdded(documentId: String, sectionTitle: String)
    access(all) event SectionRemoved(documentId: String, sectionTitle: String)
    access(all) event ParagraphAdded(documentId: String, sectionTitle: String)
    access(all) event ParagraphRemoved(documentId: String, sectionTitle: String)
    access(all) event CitationAdded(fromId: String, toId: String)
    access(all) event CitationRemoved(fromId: String, toId: String)

    // Storage paths — ONLY static constants live in the contract; no growing data
    access(all) let AdminStoragePath: StoragePath
    access(all) let CatalogStoragePath: StoragePath
    access(all) let CitationIndexStoragePath: StoragePath

    // TitleList — append-only shard of document IDs
    // One resource per contentType / author / keyword; auto-created on first use.
    access(all) resource TitleList {
        access(all) var titles: [String]

        init() { self.titles = [] }

        /// Return a value copy of the titles array.
        /// Accessing `titles` through a &TitleList reference gives `&[String]`.
        /// A function return is always a value copy, so this gives `[String]`.
        access(all) view fun getTitles(): [String] {
            return self.titles
        }

        access(contract) fun appendTitle(_ title: String) {
            self.titles.append(title)
        }

        access(contract) fun removeTitle(_ title: String) {
            var i = 0
            while i < self.titles.length {
                if self.titles[i] == title {
                    self.titles.remove(at: i)
                    return
                }
                i = i + 1
            }
        }
    }

    // DocumentCatalog — master registry stored in account storage
    // Replaces the contract-level `titles: {String: String}` dict from V1.
    access(all) resource DocumentCatalog {
        // id → contentType (minimal: only what's needed for existence checks and routing)
        access(all) let catalog: {String: String}

        init() { self.catalog = {} }

        access(contract) fun register(id: String, contentType: String) {
            self.catalog[id] = contentType
        }

        access(contract) fun deregister(id: String) {
            self.catalog.remove(key: id)
        }

        access(all) fun has(id: String): Bool {
            return self.catalog[id] != nil
        }

        access(all) fun getContentType(id: String): String? {
            return self.catalog[id]
        }

        access(all) fun getAllIds(): [String] {
            return self.catalog.keys
        }
    }

    // CitationIndex — bidirectional citation graph stored in account storage
    // Works with any content type; ID strings can be DOIs, arXiv IDs, slugs, etc.
    access(all) resource CitationIndex {
        // forward:  documentId → list of IDs it cites
        access(all) let cites: {String: [String]}
        // inverted: documentId → list of IDs that cite it
        access(all) let citedBy: {String: [String]}

        init() {
            self.cites = {}
            self.citedBy = {}
        }

        // FIX: dict[key]!.append() in Cadence operates on a COPY of the stored value,
        // not the stored value itself. Must use copy-modify-reassign pattern.
        access(contract) fun addCitation(fromId: String, toId: String) {
            // Forward index: copy → modify → reassign
            var fwd = self.cites[fromId] ?? []
            if !fwd.contains(toId) {
                fwd.append(toId)
            }
            self.cites[fromId] = fwd

            // Inverted index: copy → modify → reassign
            var inv = self.citedBy[toId] ?? []
            if !inv.contains(fromId) {
                inv.append(fromId)
            }
            self.citedBy[toId] = inv
        }

        access(contract) fun removeCitation(fromId: String, toId: String) {
            // Forward index: copy → modify → reassign
            if let existing = self.cites[fromId] {
                var fwd = existing
                if let idx = fwd.firstIndex(of: toId) {
                    fwd.remove(at: idx)
                }
                self.cites[fromId] = fwd
            }
            // Inverted index: copy → modify → reassign
            if let existing = self.citedBy[toId] {
                var inv = existing
                if let idx = inv.firstIndex(of: fromId) {
                    inv.remove(at: idx)
                }
                self.citedBy[toId] = inv
            }
        }

        access(all) fun getCites(id: String): [String] {
            return self.cites[id] ?? []
        }

        access(all) fun getCitedBy(id: String): [String] {
            return self.citedBy[id] ?? []
        }

        /// BFS forward traversal up to `depth` hops.
        /// Returns each hop level as a separate array.
        /// E.g. depth=2 on paper A returns [[papers A cites], [papers those cite]]
        access(all) fun getCitationDepth(id: String, depth: UInt8): [[String]] {
            var result: [[String]] = []
            var currentLevel: [String] = [id]
            var visited: {String: Bool} = {id: true}
            var d: UInt8 = 0
            while d < depth {
                var nextLevel: [String] = []
                for nodeId in currentLevel {
                    for cited in (self.cites[nodeId] ?? []) {
                        if visited[cited] == nil {
                            nextLevel.append(cited)
                            visited[cited] = true
                        }
                    }
                }
                if nextLevel.length == 0 {
                    break
                }
                result.append(nextLevel)
                currentLevel = nextLevel
                d = d + 1
            }
            return result
        }
    }

    // Type-specific metadata structs
    // New content types are added by appending a new struct here in a future
    // contract update (additive — no existing declarations are changed).
    // Each struct is stored in Document.extra["meta"] as AnyStruct.

    /// Scientific papers (arXiv, PubMed Central, PLOS ONE, Europe PMC, etc.)
    access(all) struct PaperMetadata {
        access(all) let doi: String?
        access(all) let journal: String?
        access(all) let arxivId: String?
        access(all) let arxivCategory: String?  // e.g. "cs.AI", "math.NT", "q-bio.GN"
        access(all) let citations: [String]     // outbound DOI / arXiv IDs this paper cites
        access(all) let version: String?        // "v1", "v2", or published version string

        init(
            doi: String?,
            journal: String?,
            arxivId: String?,
            arxivCategory: String?,
            citations: [String],
            version: String?
        ) {
            self.doi = doi
            self.journal = journal
            self.arxivId = arxivId
            self.arxivCategory = arxivCategory
            self.citations = citations
            self.version = version
        }
    }

    /// Legal documents (constitutions, court rulings, treaties, statutes, regulations)
    access(all) struct LegalMetadata {
        access(all) let jurisdiction: String    // "USA", "EU", "UN", "UK", "ICJ"
        access(all) let documentType: String    // "constitution"|"ruling"|"treaty"|"statute"|"regulation"
        access(all) let caseNumber: String?     // for court rulings
        access(all) let court: String?          // "US Supreme Court", "ICJ", "ECJ"
        access(all) let dateEnacted: String?    // ISO date string
        access(all) let citations: [String]     // legal citations (case names, statute refs)

        init(
            jurisdiction: String,
            documentType: String,
            caseNumber: String?,
            court: String?,
            dateEnacted: String?,
            citations: [String]
        ) {
            self.jurisdiction = jurisdiction
            self.documentType = documentType
            self.caseNumber = caseNumber
            self.court = court
            self.dateEnacted = dateEnacted
            self.citations = citations
        }
    }

    /// Medical guidelines and clinical protocols (WHO, CDC, NIH, etc.)
    access(all) struct MedicalMetadata {
        access(all) let issuingOrganization: String // "WHO", "CDC", "NIH", "EMA"
        access(all) let version: String?
        access(all) let dateIssued: String?         // ISO date string
        access(all) let icdCodes: [String]          // ICD-10 / ICD-11 codes if applicable
        access(all) let citations: [String]         // referenced papers or guidelines

        init(
            issuingOrganization: String,
            version: String?,
            dateIssued: String?,
            icdCodes: [String],
            citations: [String]
        ) {
            self.issuingOrganization = issuingOrganization
            self.version = version
            self.dateIssued = dateIssued
            self.icdCodes = icdCodes
            self.citations = citations
        }
    }

    /// Historical primary sources (speeches, founding documents, letters, manifestos)
    access(all) struct HistoricalMetadata {
        access(all) let dateCreated: String         // ISO or approximate ("1776-07-04", "~450 BCE")
        access(all) let location: String?           // place of origin
        access(all) let sourceInstitution: String?  // "Library of Congress", "National Archives"
        access(all) let originalLanguage: String    // ISO 639-1 code ("la", "el", "ar", "en")
        access(all) let documentType: String        // "speech"|"letter"|"treaty"|"proclamation"|"manuscript"

        init(
            dateCreated: String,
            location: String?,
            sourceInstitution: String?,
            originalLanguage: String,
            documentType: String
        ) {
            self.dateCreated = dateCreated
            self.location = location
            self.sourceInstitution = sourceInstitution
            self.originalLanguage = originalLanguage
            self.documentType = documentType
        }
    }

    /// Articles (Wikipedia, encyclopedia entries, open journalism)
    access(all) struct ArticleMetadata {
        access(all) let publication: String         // "Wikipedia", "Britannica", "The Guardian"
        access(all) let publicationDate: String?    // ISO date string
        access(all) let url: String?                // canonical URL at time of archiving
        access(all) let topic: String?              // top-level topic category
        access(all) let citations: [String]         // referenced URLs or DOIs

        init(
            publication: String,
            publicationDate: String?,
            url: String?,
            topic: String?,
            citations: [String]
        ) {
            self.publication = publication
            self.publicationDate = publicationDate
            self.url = url
            self.topic = topic
            self.citations = citations
        }
    }

    /// Technical standards (IETF RFCs, W3C specs, ISO standards, IEEE standards)
    access(all) struct StandardMetadata {
        access(all) let standardNumber: String      // "RFC 2616", "ISO 8601", "IEEE 802.11"
        access(all) let organization: String        // "IETF", "W3C", "ISO", "IEEE", "ANSI"
        access(all) let status: String              // "proposed"|"draft"|"active"|"obsolete"
        access(all) let datePublished: String?      // ISO date string
        access(all) let supersedes: [String]        // standard numbers this replaces
        access(all) let supersededBy: String?       // standard number that replaces this one

        init(
            standardNumber: String,
            organization: String,
            status: String,
            datePublished: String?,
            supersedes: [String],
            supersededBy: String?
        ) {
            self.standardNumber = standardNumber
            self.organization = organization
            self.status = status
            self.datePublished = datePublished
            self.supersedes = supersedes
            self.supersededBy = supersededBy
        }
    }

    // Section — one resource per section at its own storage path
    access(all)
    resource Section {
        access(all) let documentId: String
        access(all) let sectionTitle: String
        access(all) let index: Int
        access(all) let sectionType: String
        access(all) var paragraphs: [String]

        init(
            _ documentId: String,
            _ sectionTitle: String,
            _ index: Int,
            _ sectionType: String,
            _ paragraphs: [String]
        ) {
            self.documentId = documentId
            self.sectionTitle = sectionTitle
            self.index = index
            self.sectionType = sectionType
            self.paragraphs = paragraphs
        }

        access(AdminActions) fun addParagraph(_ paragraph: String) {
            self.paragraphs.append(paragraph)
        }

        access(AdminActions) fun removeLastParagraph(): String {
            return self.paragraphs.removeLast()
        }

        access(all) view fun getParagraph(index: Int): String {
            return self.paragraphs[index]
        }
    }

    // Document — metadata only; sections live at separate storage paths
    access(all)
    resource Document {
        access(all) let id: String
        access(all) let title: String
        access(all) let authors: [String]
        access(all) let contentType: String
        access(all) let summary: String
        access(all) let year: UInt16?
        access(all) let language: String
        access(all) let keywords: [String]
        access(all) let extra: {String: AnyStruct}

        init(
            _ id: String,
            _ title: String,
            _ authors: [String],
            _ contentType: String,
            _ summary: String,
            _ year: UInt16?,
            _ language: String,
            _ keywords: [String]
        ) {
            self.id = id
            self.title = title
            self.authors = authors
            self.contentType = contentType
            self.summary = summary
            self.year = year
            self.language = language
            self.keywords = keywords
            self.extra = {}
        }
    }

    // Admin resource
    access(all)
    resource Admin {

        /// Add a new document to the library.
        /// metadata should be one of: PaperMetadata, LegalMetadata, MedicalMetadata,
        /// HistoricalMetadata, ArticleMetadata, StandardMetadata — or nil for generic docs.
        /// Documents are stored 1-to-1 at account storage paths.
        /// CitationIndex links must be added via addCitation (ingestion pipeline).
        access(AdminActions)
        fun addDocument(
            id: String,
            title: String,
            authors: [String],
            contentType: String,
            summary: String,
            year: UInt16?,
            language: String,
            keywords: [String],
            metadata: AnyStruct?
        ) {
            assert(id.length > 0, message: "Document ID cannot be empty")
            assert(title.length > 0, message: "Title cannot be empty")
            assert(authors.length > 0, message: "Must have at least one author")
            assert(!AlexandriaV3.documentExists(id: id), message: "Document already exists: \(id)")

            let doc <- create Document(id, title, authors, contentType, summary, year, language, keywords)
            if metadata != nil {
                doc.extra["meta"] = metadata
            }

            let sanitized = AlexandriaV3.sanitizeId(id)
            let identifier = AlexandriaV3.docIdentifier(contentType: contentType, sanitizedId: sanitized)
            AlexandriaV3.account.storage.save(<- doc, to: StoragePath(identifier: identifier)!)

            AlexandriaV3.getCatalog().register(id: id, contentType: contentType)

            emit DocumentAdded(id: id, title: title, contentType: contentType)
        }

        /// Append document id to a type / author / keyword TitleList shard (one shard write per tx).
        access(AdminActions)
        fun addToIndex(id: String, indexType: String, value: String) {
            assert(AlexandriaV3.documentExists(id: id), message: "Document does not exist: \(id)")
            assert(value.length > 0, message: "Index value cannot be empty")

            if indexType == "type" {
                AlexandriaV3.borrowOrCreateTitleList(
                    identifier: AlexandriaV3.typeIndexIdentifier(contentType: value)
                ).appendTitle(id)
            } else if indexType == "author" {
                AlexandriaV3.borrowOrCreateTitleList(
                    identifier: AlexandriaV3.authorIndexIdentifier(author: value)
                ).appendTitle(id)
            } else if indexType == "keyword" {
                AlexandriaV3.borrowOrCreateTitleList(
                    identifier: AlexandriaV3.keywordIndexIdentifier(keyword: value)
                ).appendTitle(id)
            } else {
                panic("AlexandriaV3: invalid indexType: ".concat(indexType))
            }
        }

        /// Store section at its own path; register title in per-document section TitleList.
        access(AdminActions)
        fun addSection(
            documentId: String,
            sectionTitle: String,
            index: Int,
            sectionType: String,
            paragraphs: [String]
        ) {
            assert(AlexandriaV3.documentExists(id: documentId), message: "Document does not exist: \(documentId)")
            let contentType = AlexandriaV3.getCatalog().getContentType(id: documentId)!
            let sanitized = AlexandriaV3.sanitizeId(documentId)
            let pathId = AlexandriaV3.sectionIdentifier(
                contentType: contentType,
                sanitizedId: sanitized,
                sanitizedSectionTitle: AlexandriaV3.sanitizeId(sectionTitle)
            )
            let path = StoragePath(identifier: pathId)!
            assert(
                AlexandriaV3.account.storage.borrow<&Section>(from: path) == nil,
                message: "Section already exists: ".concat(sectionTitle)
            )
            let section <- create Section(documentId, sectionTitle, index, sectionType, paragraphs)
            AlexandriaV3.account.storage.save(<- section, to: path)
            AlexandriaV3.borrowOrCreateTitleList(
                identifier: AlexandriaV3.sectionRegistryIdentifier(contentType: contentType, sanitizedId: sanitized)
            ).appendTitle(sectionTitle)
            emit SectionAdded(documentId: documentId, sectionTitle: sectionTitle)
        }

        access(AdminActions)
        fun addParagraph(documentId: String, sectionTitle: String, paragraph: String) {
            let sec = AlexandriaV3.borrowSectionAdmin(documentId: documentId, sectionTitle: sectionTitle)
            sec.addParagraph(paragraph)
            emit ParagraphAdded(documentId: documentId, sectionTitle: sectionTitle)
        }

        access(AdminActions)
        fun removeSection(documentId: String, sectionTitle: String) {
            let contentType = AlexandriaV3.getCatalog().getContentType(id: documentId)!
            let sanitized = AlexandriaV3.sanitizeId(documentId)
            let pathId = AlexandriaV3.sectionIdentifier(
                contentType: contentType,
                sanitizedId: sanitized,
                sanitizedSectionTitle: AlexandriaV3.sanitizeId(sectionTitle)
            )
            let sec <- AlexandriaV3.account.storage.load<@Section>(from: StoragePath(identifier: pathId)!)!
            destroy sec
            AlexandriaV3.borrowOrCreateTitleList(
                identifier: AlexandriaV3.sectionRegistryIdentifier(contentType: contentType, sanitizedId: sanitized)
            ).removeTitle(sectionTitle)
            emit SectionRemoved(documentId: documentId, sectionTitle: sectionTitle)
        }

        // Add an explicit citation link between any two document IDs
        // (also used to backfill citation links for existing Gutenberg books)
        access(AdminActions)
        fun addCitation(fromId: String, toId: String) {
            AlexandriaV3.getCitationIndex().addCitation(fromId: fromId, toId: toId)
            emit CitationAdded(fromId: fromId, toId: toId)
        }

        // Remove a citation link
        access(AdminActions)
        fun removeCitation(fromId: String, toId: String) {
            AlexandriaV3.getCitationIndex().removeCitation(fromId: fromId, toId: toId)
            emit CitationRemoved(fromId: fromId, toId: toId)
        }

        // Remove a document entirely (removes from storage, catalog, and type index)
        access(AdminActions)
        fun removeDocument(id: String) {
            assert(AlexandriaV3.documentExists(id: id), message: "Document does not exist: \(id)")
            let contentType = AlexandriaV3.getCatalog().getContentType(id: id)!
            let sanitized = AlexandriaV3.sanitizeId(id)
            let identifier = AlexandriaV3.docIdentifier(contentType: contentType, sanitizedId: sanitized)
            let doc <- AlexandriaV3.account.storage.load<@AlexandriaV3.Document>(
                from: StoragePath(identifier: identifier)!
            )!
            destroy doc
            AlexandriaV3.getCatalog().deregister(id: id)
            emit DocumentRemoved(id: id, contentType: contentType)
        }

        // Create a new Admin capability
        access(AdminActions)
        fun createAdmin(): @Admin {
            return <- create Admin()
        }
    }

    // Public query — documents and sections

    access(all)
    fun getDocument(id: String): &Document? {
        if !self.documentExists(id: id) {
            return nil
        }
        let contentType = self.getCatalog().getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        let identifier = self.docIdentifier(contentType: contentType, sanitizedId: sanitized)
        return AlexandriaV3.account.storage.borrow<&AlexandriaV3.Document>(
            from: StoragePath(identifier: identifier)!
        )
    }

    access(all)
    fun getSection(id: String, sectionTitle: String): &Section? {
        if !self.documentExists(id: id) {
            return nil
        }
        let contentType = self.getCatalog().getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        let pathId = self.sectionIdentifier(
            contentType: contentType,
            sanitizedId: sanitized,
            sanitizedSectionTitle: self.sanitizeId(sectionTitle)
        )
        if let path = StoragePath(identifier: pathId) {
            return AlexandriaV3.account.storage.borrow<&Section>(from: path)
        }
        return nil
    }

    access(all)
    fun getDocumentSectionTitles(id: String): [String] {
        if !self.documentExists(id: id) {
            return []
        }
        let contentType = self.getCatalog().getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        if let path = StoragePath(identifier: self.sectionRegistryIdentifier(contentType: contentType, sanitizedId: sanitized)) {
            if let shard = AlexandriaV3.account.storage.borrow<&TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentParagraph(id: String, sectionTitle: String, paragraphIndex: Int): String? {
        if let sec = self.getSection(id: id, sectionTitle: sectionTitle) {
            return sec.getParagraph(index: paragraphIndex)
        }
        return nil
    }

    access(all)
    fun documentExists(id: String): Bool {
        return self.getCatalog().has(id: id)
    }

    access(all)
    fun getAllDocumentIds(): [String] {
        return self.getCatalog().getAllIds()
    }

    access(all)
    fun documentExistsBatch(ids: [String]): [Bool] {
        let catalog = self.getCatalog()
        var out: [Bool] = []
        for id in ids {
            out.append(catalog.has(id: id))
        }
        return out
    }

    access(all)
    fun getDocumentsByType(contentType: String): [String] {
        if let path = StoragePath(identifier: self.typeIndexIdentifier(contentType: contentType)) {
            if let shard = AlexandriaV3.account.storage.borrow<&AlexandriaV3.TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentsByAuthor(author: String): [String] {
        if let path = StoragePath(identifier: self.authorIndexIdentifier(author: author)) {
            if let shard = AlexandriaV3.account.storage.borrow<&AlexandriaV3.TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentsByKeyword(keyword: String): [String] {
        if let path = StoragePath(identifier: self.keywordIndexIdentifier(keyword: keyword)) {
            if let shard = AlexandriaV3.account.storage.borrow<&AlexandriaV3.TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    // Public query — Citation graph

    access(all)
    fun getCites(id: String): [String] {
        return self.getCitationIndex().getCites(id: id)
    }

    access(all)
    fun getCitedBy(id: String): [String] {
        return self.getCitationIndex().getCitedBy(id: id)
    }

    /// BFS traversal of the citation graph forward from `id`.
    /// depth=1 → direct citations; depth=2 → citations of citations; etc.
    access(all)
    fun getCitationDepth(id: String, depth: UInt8): [[String]] {
        return self.getCitationIndex().getCitationDepth(id: id, depth: depth)
    }

    // Private helpers

    access(self) fun getCatalog(): &DocumentCatalog {
        return AlexandriaV3.account.storage.borrow<&AlexandriaV3.DocumentCatalog>(
            from: AlexandriaV3.CatalogStoragePath
        ) ?? panic("AlexandriaV3: catalog not initialized — call setupCatalog() first")
    }

    access(self) fun getCitationIndex(): &CitationIndex {
        return AlexandriaV3.account.storage.borrow<&AlexandriaV3.CitationIndex>(
            from: AlexandriaV3.CitationIndexStoragePath
        ) ?? panic("AlexandriaV3: citation index not initialized — call setupCitationIndex() first")
    }

    access(self) fun borrowSectionAdmin(documentId: String, sectionTitle: String): auth(AdminActions) &Section {
        assert(self.documentExists(id: documentId), message: "Document does not exist: \(documentId)")
        let contentType = self.getCatalog().getContentType(id: documentId)!
        let sanitized = self.sanitizeId(documentId)
        let pathId = self.sectionIdentifier(
            contentType: contentType,
            sanitizedId: sanitized,
            sanitizedSectionTitle: self.sanitizeId(sectionTitle)
        )
        return AlexandriaV3.account.storage.borrow<auth(AdminActions) &Section>(
            from: StoragePath(identifier: pathId)!
        ) ?? panic("AlexandriaV3: Section not found: ".concat(sectionTitle))
    }

    /// Get or create a TitleList shard at the given identifier path.
    access(self) fun borrowOrCreateTitleList(identifier: String): &TitleList {
        let path = StoragePath(identifier: identifier)!
        if let existing = AlexandriaV3.account.storage.borrow<&TitleList>(from: path) {
            return existing
        }
        AlexandriaV3.account.storage.save(<- create TitleList(), to: path)
        return AlexandriaV3.account.storage.borrow<&TitleList>(from: path)!
    }

    /// Replace characters that are invalid in Flow StoragePath identifiers with underscores.
    /// Handles DOIs (10.1038/nature12345), arXiv IDs (2301.00001v2), and general slugs.
    access(self) fun sanitizeId(_ id: String): String {
        var s = id
        s = s.replaceAll(of: " ",  with: "_")
        s = s.replaceAll(of: "/",  with: "_")
        s = s.replaceAll(of: ".",  with: "_")
        s = s.replaceAll(of: "-",  with: "_")
        s = s.replaceAll(of: ":",  with: "_")
        s = s.replaceAll(of: "(",  with: "_")
        s = s.replaceAll(of: ")",  with: "_")
        s = s.replaceAll(of: ",",  with: "_")
        s = s.replaceAll(of: "'",  with: "_")
        s = s.replaceAll(of: "\"", with: "_")
        s = s.replaceAll(of: ";",  with: "_")
        s = s.replaceAll(of: "=",  with: "_")
        s = s.replaceAll(of: "&",  with: "_")
        s = s.replaceAll(of: "#",  with: "_")
        s = s.replaceAll(of: "?",  with: "_")
        return s
    }

    access(self) fun docIdentifier(contentType: String, sanitizedId: String): String {
        return "AlexandriaV3_\(AlexandriaV3.account.address)_\(contentType)_\(sanitizedId)"
    }

    access(self) fun sectionIdentifier(contentType: String, sanitizedId: String, sanitizedSectionTitle: String): String {
        return "AlexandriaV3_\(AlexandriaV3.account.address)_\(contentType)_\(sanitizedId)_s_\(sanitizedSectionTitle)"
    }

    access(self) fun sectionRegistryIdentifier(contentType: String, sanitizedId: String): String {
        return "AlexandriaV3_\(AlexandriaV3.account.address)_\(contentType)_\(sanitizedId)_sections"
    }

    access(self) fun typeIndexIdentifier(contentType: String): String {
        // FIX: sanitize contentType so content types with spaces/special chars
        // (e.g. "science fiction") don't cause StoragePath(identifier:) to return nil
        return "AlexandriaV3_\(AlexandriaV3.account.address)_TypeIdx_\(self.sanitizeId(contentType))"
    }

    access(self) fun authorIndexIdentifier(author: String): String {
        return "AlexandriaV3_\(AlexandriaV3.account.address)_AuthorIdx_\(self.sanitizeId(author))"
    }

    access(self) fun keywordIndexIdentifier(keyword: String): String {
        return "AlexandriaV3_\(AlexandriaV3.account.address)_KeywordIdx_\(self.sanitizeId(keyword))"
    }

    // init
    init() {
        // Path literals — zero runtime cost (no string interpolation, no storage writes).
        // Storage.save() on this account (14k+ books in atree) alone costs ~9,700 CU,
        // which exceeds Flow mainnet's 9,999-CU deployment limit.
        // All resources are created lazily on first use in getCatalog() /
        // getCitationIndex(), and Admin is created via setup() after deployment.
        self.AdminStoragePath         = /storage/AlexandriaV3_Admin
        self.CatalogStoragePath       = /storage/AlexandriaV3_Catalog
        self.CitationIndexStoragePath = /storage/AlexandriaV3_CitationIndex
        emit ContractInitialized()
    }

    // ── One-time setup ───────────────────────────────────────────────────────────
    // Writing to this account's storage tree (14 k+ books → deep atree) costs
    // ~9,899 CU per save — just below Flow mainnet's 9,999-CU hard limit.
    // Three saves can't fit in one transaction, so each resource is initialized
    // via its own transaction (each sent with --compute-limit 9999).
    // Run in order: setupAdmin → setupCatalog → setupCitationIndex.

    // Step 1 — creates the Admin capability resource (one save, ~9,899 CU).
    access(all) fun setupAdmin() {
        assert(
            AlexandriaV3.account.storage.borrow<&Admin>(from: AlexandriaV3.AdminStoragePath) == nil,
            message: "AlexandriaV3: admin already set up"
        )
        AlexandriaV3.account.storage.save(<- create Admin(), to: AlexandriaV3.AdminStoragePath)
    }

    // Step 2 — creates the DocumentCatalog (one save, ~9,899 CU).
    access(all) fun setupCatalog() {
        assert(
            AlexandriaV3.account.storage.borrow<&DocumentCatalog>(from: AlexandriaV3.CatalogStoragePath) == nil,
            message: "AlexandriaV3: catalog already set up"
        )
        AlexandriaV3.account.storage.save(<- create DocumentCatalog(), to: AlexandriaV3.CatalogStoragePath)
    }

    // Step 3 — creates the CitationIndex (one save, ~9,899 CU).
    access(all) fun setupCitationIndex() {
        assert(
            AlexandriaV3.account.storage.borrow<&CitationIndex>(from: AlexandriaV3.CitationIndexStoragePath) == nil,
            message: "AlexandriaV3: citation index already set up"
        )
        AlexandriaV3.account.storage.save(<- create CitationIndex(), to: AlexandriaV3.CitationIndexStoragePath)
    }
}
