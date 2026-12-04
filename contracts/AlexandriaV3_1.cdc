// The Alexandria Library V3.1 — Preserving All Human Knowledge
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
contract AlexandriaV3_1 {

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
    access(all) event IndexedInBucket(indexKind: String, value: String, id: String, bucket: String)

    /// Characters of sanitizeId(documentId) used as index/catalog bucket key.
    access(all) let INDEX_BUCKET_CHARS: Int

    // Storage paths — ONLY static constants live in the contract; no growing data
    access(all) let AdminStoragePath: StoragePath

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

        access(all) fun getTitlesSlice(offset: Int, limit: Int): [String] {
            if offset >= self.titles.length || limit <= 0 {
                return []
            }
            var out: [String] = []
            var i = offset
            var n = 0
            while i < self.titles.length && n < limit {
                out.append(self.titles[i])
                i = i + 1
                n = n + 1
            }
            return out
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

    /// Per-bucket catalog shard: document id → contentType (bounded by bucket size).
    access(all) resource CatalogShard {
        access(all) var entries: {String: String}

        init() { self.entries = {} }

        access(contract) fun register(id: String, contentType: String) {
            self.entries[id] = contentType
        }

        access(contract) fun deregister(id: String) {
            self.entries.remove(key: id)
        }

        access(all) fun has(id: String): Bool {
            return self.entries[id] != nil
        }

        access(all) fun getContentType(id: String): String? {
            return self.entries[id]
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
            assert(!AlexandriaV3_1.documentExists(id: id), message: "Document already exists: \(id)")

            let doc <- create Document(id, title, authors, contentType, summary, year, language, keywords)
            if metadata != nil {
                doc.extra["meta"] = metadata
            }

            let sanitized = AlexandriaV3_1.sanitizeId(id)
            let identifier = AlexandriaV3_1.docIdentifier(contentType: contentType, sanitizedId: sanitized)
            AlexandriaV3_1.account.storage.save(<- doc, to: StoragePath(identifier: identifier)!)

            let bucket = AlexandriaV3_1.indexBucket(id: id)
            AlexandriaV3_1.registerInCatalog(id: id, contentType: contentType, bucket: bucket)

            emit DocumentAdded(id: id, title: title, contentType: contentType)
        }

        /// Append document id to a type / author / keyword TitleList shard (one shard write per tx).
        access(AdminActions)
        fun addToIndex(id: String, indexType: String, value: String) {
            assert(AlexandriaV3_1.documentExists(id: id), message: "Document does not exist: \(id)")
            assert(value.length > 0, message: "Index value cannot be empty")

            let bucket = AlexandriaV3_1.indexBucket(id: id)
            if indexType == "type" {
                let shardId = AlexandriaV3_1.typeIndexIdentifier(contentType: value, bucket: bucket)
                AlexandriaV3_1.borrowOrCreateTitleList(identifier: shardId).appendTitle(id)
                AlexandriaV3_1.ensureBucketRegistered(indexKind: "type", value: value, bucket: bucket)
            } else if indexType == "author" {
                let shardId = AlexandriaV3_1.authorIndexIdentifier(author: value, bucket: bucket)
                AlexandriaV3_1.borrowOrCreateTitleList(identifier: shardId).appendTitle(id)
                AlexandriaV3_1.ensureBucketRegistered(indexKind: "author", value: value, bucket: bucket)
            } else if indexType == "keyword" {
                let shardId = AlexandriaV3_1.keywordIndexIdentifier(keyword: value, bucket: bucket)
                AlexandriaV3_1.borrowOrCreateTitleList(identifier: shardId).appendTitle(id)
                AlexandriaV3_1.ensureBucketRegistered(indexKind: "keyword", value: value, bucket: bucket)
            } else {
                panic("AlexandriaV3_1: invalid indexType: ".concat(indexType))
            }
            emit IndexedInBucket(indexKind: indexType, value: value, id: id, bucket: bucket)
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
            assert(AlexandriaV3_1.documentExists(id: documentId), message: "Document does not exist: \(documentId)")
            let contentType = AlexandriaV3_1.getContentType(id: documentId)!
            let sanitized = AlexandriaV3_1.sanitizeId(documentId)
            let pathId = AlexandriaV3_1.sectionIdentifier(
                contentType: contentType,
                sanitizedId: sanitized,
                sanitizedSectionTitle: AlexandriaV3_1.sanitizeId(sectionTitle)
            )
            let path = StoragePath(identifier: pathId)!
            assert(
                AlexandriaV3_1.account.storage.borrow<&Section>(from: path) == nil,
                message: "Section already exists: ".concat(sectionTitle)
            )
            let section <- create Section(documentId, sectionTitle, index, sectionType, paragraphs)
            AlexandriaV3_1.account.storage.save(<- section, to: path)
            AlexandriaV3_1.borrowOrCreateTitleList(
                identifier: AlexandriaV3_1.sectionRegistryIdentifier(contentType: contentType, sanitizedId: sanitized)
            ).appendTitle(sectionTitle)
            emit SectionAdded(documentId: documentId, sectionTitle: sectionTitle)
        }

        access(AdminActions)
        fun addParagraph(documentId: String, sectionTitle: String, paragraph: String) {
            let sec = AlexandriaV3_1.borrowSectionAdmin(documentId: documentId, sectionTitle: sectionTitle)
            sec.addParagraph(paragraph)
            emit ParagraphAdded(documentId: documentId, sectionTitle: sectionTitle)
        }

        access(AdminActions)
        fun removeSection(documentId: String, sectionTitle: String) {
            let contentType = AlexandriaV3_1.getContentType(id: documentId)!
            let sanitized = AlexandriaV3_1.sanitizeId(documentId)
            let pathId = AlexandriaV3_1.sectionIdentifier(
                contentType: contentType,
                sanitizedId: sanitized,
                sanitizedSectionTitle: AlexandriaV3_1.sanitizeId(sectionTitle)
            )
            let sec <- AlexandriaV3_1.account.storage.load<@Section>(from: StoragePath(identifier: pathId)!)!
            destroy sec
            AlexandriaV3_1.borrowOrCreateTitleList(
                identifier: AlexandriaV3_1.sectionRegistryIdentifier(contentType: contentType, sanitizedId: sanitized)
            ).removeTitle(sectionTitle)
            emit SectionRemoved(documentId: documentId, sectionTitle: sectionTitle)
        }

        // Add an explicit citation link between any two document IDs
        // (also used to backfill citation links for existing Gutenberg books)
        access(AdminActions)
        fun addCitation(fromId: String, toId: String) {
            AlexandriaV3_1.addCitationToShards(fromId: fromId, toId: toId)
            emit CitationAdded(fromId: fromId, toId: toId)
        }

        // Remove a citation link
        access(AdminActions)
        fun removeCitation(fromId: String, toId: String) {
            AlexandriaV3_1.removeCitationFromShards(fromId: fromId, toId: toId)
            emit CitationRemoved(fromId: fromId, toId: toId)
        }

        // Remove a document entirely (storage, catalog shard, index shards)
        access(AdminActions)
        fun removeDocument(id: String) {
            assert(AlexandriaV3_1.documentExists(id: id), message: "Document does not exist: \(id)")
            let contentType = AlexandriaV3_1.getContentType(id: id)!
            let bucket = AlexandriaV3_1.indexBucket(id: id)
            let sanitized = AlexandriaV3_1.sanitizeId(id)
            let identifier = AlexandriaV3_1.docIdentifier(contentType: contentType, sanitizedId: sanitized)
            let doc <- AlexandriaV3_1.account.storage.load<@AlexandriaV3_1.Document>(
                from: StoragePath(identifier: identifier)!
            )!
            let authors = doc.authors
            let keywords = doc.keywords
            destroy doc
            AlexandriaV3_1.deregisterFromCatalog(id: id, bucket: bucket)
            AlexandriaV3_1.removeIdFromTitleList(
                identifier: AlexandriaV3_1.typeIndexIdentifier(contentType: contentType, bucket: bucket),
                docId: id
            )
            for author in authors {
                AlexandriaV3_1.removeIdFromTitleList(
                    identifier: AlexandriaV3_1.authorIndexIdentifier(author: author, bucket: bucket),
                    docId: id
                )
            }
            for kw in keywords {
                AlexandriaV3_1.removeIdFromTitleList(
                    identifier: AlexandriaV3_1.keywordIndexIdentifier(keyword: kw, bucket: bucket),
                    docId: id
                )
            }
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
        let contentType = self.getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        let identifier = self.docIdentifier(contentType: contentType, sanitizedId: sanitized)
        return AlexandriaV3_1.account.storage.borrow<&AlexandriaV3_1.Document>(
            from: StoragePath(identifier: identifier)!
        )
    }

    access(all)
    fun getSection(id: String, sectionTitle: String): &Section? {
        if !self.documentExists(id: id) {
            return nil
        }
        let contentType = self.getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        let pathId = self.sectionIdentifier(
            contentType: contentType,
            sanitizedId: sanitized,
            sanitizedSectionTitle: self.sanitizeId(sectionTitle)
        )
        if let path = StoragePath(identifier: pathId) {
            return AlexandriaV3_1.account.storage.borrow<&Section>(from: path)
        }
        return nil
    }

    access(all)
    fun getDocumentSectionTitles(id: String): [String] {
        if !self.documentExists(id: id) {
            return []
        }
        let contentType = self.getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        if let path = StoragePath(identifier: self.sectionRegistryIdentifier(contentType: contentType, sanitizedId: sanitized)) {
            if let shard = AlexandriaV3_1.account.storage.borrow<&TitleList>(from: path) {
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
        return self.getContentType(id: id) != nil
    }

    access(all)
    fun getAllDocumentIds(): [String] {
        panic("AlexandriaV3_1: use AlexandriaIndex paginated listing — unbounded catalog scan removed")
    }

    access(all)
    fun documentExistsBatch(ids: [String]): [Bool] {
        var out: [Bool] = []
        for id in ids {
            out.append(self.documentExists(id: id))
        }
        return out
    }

    access(all)
    fun getIndexBuckets(indexKind: String, value: String): [String] {
        if let path = StoragePath(identifier: self.bucketRegistryIdentifier(indexKind: indexKind, value: value)) {
            if let reg = AlexandriaV3_1.account.storage.borrow<&TitleList>(from: path) {
                return reg.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentsByType(contentType: String, bucket: String): [String] {
        return self.borrowTitleListTitles(
            identifier: self.typeIndexIdentifier(contentType: contentType, bucket: bucket)
        )
    }

    access(all)
    fun getDocumentsByAuthor(author: String, bucket: String): [String] {
        return self.borrowTitleListTitles(
            identifier: self.authorIndexIdentifier(author: author, bucket: bucket)
        )
    }

    access(all)
    fun getDocumentsByKeyword(keyword: String, bucket: String): [String] {
        return self.borrowTitleListTitles(
            identifier: self.keywordIndexIdentifier(keyword: keyword, bucket: bucket)
        )
    }

    access(all)
    fun getDocumentsByTypeSlice(contentType: String, bucket: String, offset: Int, limit: Int): [String] {
        return self.borrowTitleListSlice(
            identifier: self.typeIndexIdentifier(contentType: contentType, bucket: bucket),
            offset: offset,
            limit: limit
        )
    }

    access(all)
    fun getDocumentsByAuthorSlice(author: String, bucket: String, offset: Int, limit: Int): [String] {
        return self.borrowTitleListSlice(
            identifier: self.authorIndexIdentifier(author: author, bucket: bucket),
            offset: offset,
            limit: limit
        )
    }

    access(all)
    fun getDocumentsByKeywordSlice(keyword: String, bucket: String, offset: Int, limit: Int): [String] {
        return self.borrowTitleListSlice(
            identifier: self.keywordIndexIdentifier(keyword: keyword, bucket: bucket),
            offset: offset,
            limit: limit
        )
    }

    access(all)
    fun getContentType(id: String): String? {
        let bucket = self.indexBucket(id: id)
        if let shard = self.borrowCatalogShard(bucket: bucket) {
            return shard.getContentType(id: id)
        }
        return nil
    }

    // Public query — Citation graph

    access(all)
    fun getCites(id: String): [String] {
        return self.borrowTitleListTitles(identifier: self.citationFwdIdentifier(fromId: id))
    }

    access(all)
    fun getCitedBy(id: String): [String] {
        return self.borrowTitleListTitles(identifier: self.citationRevIdentifier(toId: id))
    }

    /// BFS traversal of the citation graph forward from `id`.
    access(all)
    fun getCitationDepth(id: String, depth: UInt8): [[String]] {
        var result: [[String]] = []
        var currentLevel: [String] = [id]
        var visited: {String: Bool} = {id: true}
        var d: UInt8 = 0
        while d < depth {
            var nextLevel: [String] = []
            for nodeId in currentLevel {
                for cited in self.getCites(id: nodeId) {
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

    // Private helpers

    access(self) fun borrowSectionAdmin(documentId: String, sectionTitle: String): auth(AdminActions) &Section {
        assert(self.documentExists(id: documentId), message: "Document does not exist: \(documentId)")
        let contentType = self.getContentType(id: documentId)!
        let sanitized = self.sanitizeId(documentId)
        let pathId = self.sectionIdentifier(
            contentType: contentType,
            sanitizedId: sanitized,
            sanitizedSectionTitle: self.sanitizeId(sectionTitle)
        )
        return AlexandriaV3_1.account.storage.borrow<auth(AdminActions) &Section>(
            from: StoragePath(identifier: pathId)!
        ) ?? panic("AlexandriaV3_1: Section not found: ".concat(sectionTitle))
    }

    /// Get or create a TitleList shard at the given identifier path.
    access(self) fun borrowOrCreateTitleList(identifier: String): &TitleList {
        let path = StoragePath(identifier: identifier)!
        if let existing = AlexandriaV3_1.account.storage.borrow<&TitleList>(from: path) {
            return existing
        }
        AlexandriaV3_1.account.storage.save(<- create TitleList(), to: path)
        return AlexandriaV3_1.account.storage.borrow<&TitleList>(from: path)!
    }

    access(self) fun borrowOrCreateCatalogShard(bucket: String): &CatalogShard {
        let path = StoragePath(identifier: self.catalogShardIdentifier(bucket: bucket))!
        if let existing = AlexandriaV3_1.account.storage.borrow<&CatalogShard>(from: path) {
            return existing
        }
        AlexandriaV3_1.account.storage.save(<- create CatalogShard(), to: path)
        return AlexandriaV3_1.account.storage.borrow<&CatalogShard>(from: path)!
    }

    access(self) fun borrowCatalogShard(bucket: String): &CatalogShard? {
        if let path = StoragePath(identifier: self.catalogShardIdentifier(bucket: bucket)) {
            return AlexandriaV3_1.account.storage.borrow<&CatalogShard>(from: path)
        }
        return nil
    }

    access(self) fun registerInCatalog(id: String, contentType: String, bucket: String) {
        self.borrowOrCreateCatalogShard(bucket: bucket).register(id: id, contentType: contentType)
    }

    access(self) fun deregisterFromCatalog(id: String, bucket: String) {
        if let shard = self.borrowCatalogShard(bucket: bucket) {
            shard.deregister(id: id)
        }
    }

    access(self) fun ensureBucketRegistered(indexKind: String, value: String, bucket: String) {
        let reg = self.borrowOrCreateTitleList(
            identifier: self.bucketRegistryIdentifier(indexKind: indexKind, value: value)
        )
        let buckets = reg.getTitles()
        var found = false
        for b in buckets {
            if b == bucket {
                found = true
                break
            }
        }
        if !found {
            reg.appendTitle(bucket)
        }
    }

    access(self) fun addCitationToShards(fromId: String, toId: String) {
        let fwd = self.borrowOrCreateTitleList(identifier: self.citationFwdIdentifier(fromId: fromId))
        let titles = fwd.getTitles()
        if !titles.contains(toId) {
            fwd.appendTitle(toId)
        }
        let rev = self.borrowOrCreateTitleList(identifier: self.citationRevIdentifier(toId: toId))
        let citedBy = rev.getTitles()
        if !citedBy.contains(fromId) {
            rev.appendTitle(fromId)
        }
    }

    access(self) fun removeCitationFromShards(fromId: String, toId: String) {
        self.removeIdFromTitleList(identifier: self.citationFwdIdentifier(fromId: fromId), docId: toId)
        self.removeIdFromTitleList(identifier: self.citationRevIdentifier(toId: toId), docId: fromId)
    }

    access(self) fun removeIdFromTitleList(identifier: String, docId: String) {
        if let path = StoragePath(identifier: identifier) {
            if let shard = AlexandriaV3_1.account.storage.borrow<&TitleList>(from: path) {
                shard.removeTitle(docId)
            }
        }
    }

    access(self) fun borrowTitleListTitles(identifier: String): [String] {
        if let path = StoragePath(identifier: identifier) {
            if let shard = AlexandriaV3_1.account.storage.borrow<&TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(self) fun borrowTitleListSlice(identifier: String, offset: Int, limit: Int): [String] {
        if let path = StoragePath(identifier: identifier) {
            if let shard = AlexandriaV3_1.account.storage.borrow<&TitleList>(from: path) {
                return shard.getTitlesSlice(offset: offset, limit: limit)
            }
        }
        return []
    }

    access(all) fun indexBucket(id: String): String {
        let sanitized = self.sanitizeId(id)
        if sanitized.length <= self.INDEX_BUCKET_CHARS {
            return sanitized
        }
        let bytes = sanitized.utf8.slice(from: 0, upTo: self.INDEX_BUCKET_CHARS)
        return String.fromUTF8(bytes) ?? sanitized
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
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_\(contentType)_\(sanitizedId)"
    }

    access(self) fun sectionIdentifier(contentType: String, sanitizedId: String, sanitizedSectionTitle: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_\(contentType)_\(sanitizedId)_s_\(sanitizedSectionTitle)"
    }

    access(self) fun sectionRegistryIdentifier(contentType: String, sanitizedId: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_\(contentType)_\(sanitizedId)_sections"
    }

    access(self) fun catalogShardIdentifier(bucket: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_CatalogShard_b\(bucket)"
    }

    access(self) fun typeIndexIdentifier(contentType: String, bucket: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_TypeIdx_\(self.sanitizeId(contentType))_b\(bucket)"
    }

    access(self) fun authorIndexIdentifier(author: String, bucket: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_AuthorIdx_\(self.sanitizeId(author))_b\(bucket)"
    }

    access(self) fun keywordIndexIdentifier(keyword: String, bucket: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_KeywordIdx_\(self.sanitizeId(keyword))_b\(bucket)"
    }

    access(self) fun bucketRegistryIdentifier(indexKind: String, value: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_BucketReg_\(self.sanitizeId(indexKind))_\(self.sanitizeId(value))"
    }

    access(self) fun citationFwdIdentifier(fromId: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_CitFwd_\(self.sanitizeId(fromId))"
    }

    access(self) fun citationRevIdentifier(toId: String): String {
        return "AlexandriaV3_1_\(AlexandriaV3_1.account.address)_CitRev_\(self.sanitizeId(toId))"
    }

    // init
    init() {
        self.INDEX_BUCKET_CHARS = 2
        self.AdminStoragePath = /storage/AlexandriaV3_1_Admin
        emit ContractInitialized()
    }

    // One-time setup — Admin only; indexes and catalog shards are lazy.
    access(all) fun setupAdmin() {
        assert(
            AlexandriaV3_1.account.storage.borrow<&Admin>(from: AlexandriaV3_1.AdminStoragePath) == nil,
            message: "AlexandriaV3_1: admin already set up"
        )
        AlexandriaV3_1.account.storage.save(<- create Admin(), to: AlexandriaV3_1.AdminStoragePath)
    }
}
