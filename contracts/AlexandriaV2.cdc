// The Alexandria Library V2 — Preserving All Human Knowledge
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
import "Alexandria"

access(all)
contract AlexandriaV2 {

    // Entitlements
    access(all) entitlement LibrarianActions
    access(all) entitlement AdminActions
    access(all) entitlement UserActions

    // Events
    access(all) event ContractInitialized()
    access(all) event DocumentAdded(id: String, title: String, contentType: String)
    access(all) event DocumentRemoved(id: String, contentType: String)
    access(all) event SectionNameAdded(documentId: String, sectionTitle: String)
    access(all) event SectionAdded(documentId: String, sectionTitle: String)
    access(all) event SectionRemoved(documentId: String, sectionTitle: String)
    access(all) event SectionSubmitted(documentId: String, sectionTitle: String, librarian: Address)
    access(all) event SectionApproved(documentId: String, sectionTitle: String, librarian: Address)
    access(all) event ParagraphAdded(documentId: String, sectionTitle: String)
    access(all) event ParagraphRemoved(documentId: String, sectionTitle: String)
    access(all) event CitationAdded(fromId: String, toId: String)
    access(all) event CitationRemoved(fromId: String, toId: String)
    access(all) event IndexedInBucket(indexKind: String, value: String, id: String, bucket: String)

    // Storage paths — ONLY static constants live in the contract; no growing data
    access(all) let AdminStoragePath: StoragePath
    access(all) let LibrarianStoragePath: StoragePath
    access(all) let CatalogStoragePath: StoragePath
    access(all) let CitationIndexStoragePath: StoragePath
    access(all) let UserPreferenceStoragePath: StoragePath
    access(all) let UserPreferencePublicPath: PublicPath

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

    // Section struct — replaces Chapter from V1; adds sectionType field
    access(all)
    struct Section {
        access(all) let documentId: String
        access(all) let sectionTitle: String
        access(all) let index: Int
        // Allowed types: "abstract"|"introduction"|"methods"|"results"|"discussion"
        //                "conclusion"|"body"|"bibliography"|"appendix"
        access(all) let sectionType: String
        access(all) let paragraphs: [String]
        access(all) let extra: {String: AnyStruct}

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
            self.extra = {}
        }

        access(all) fun addParagraph(paragraph: String) {
            self.paragraphs.append(paragraph)
        }

        access(all) fun removeLastParagraph(): String {
            return self.paragraphs.removeLast()
        }

        access(all) view fun getParagraph(index: Int): String {
            return self.paragraphs[index]
        }
    }

    // Document resource — one instance per document, stored in account storage
    access(all)
    resource Document {
        access(all) let id: String
        access(all) let title: String
        access(all) let authors: [String]       // array — papers / legal docs have many authors
        access(all) let contentType: String     // "paper"|"legal"|"medical"|"historical"|"article"|"standard"
        access(all) let summary: String         // abstract for papers, description otherwise
        access(all) let year: UInt16?
        access(all) let language: String        // ISO 639-1 code
        access(all) let keywords: [String]      // indexed for keyword search
        // Approved sections (chapterName → Section)
        access(all) let sections: {String: Section?}
        // Section name registry (guides Librarians on what content is expected)
        access(all) let sectionNames: {String: Bool}
        // Pending submissions: sectionTitle → { librarian address → Section }
        access(all) let pendingReview: {String: {Address: Section?}}
        // Escape hatch: stores typed metadata struct under key "meta"
        // and any future fields under custom keys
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
            self.sections = {}
            self.sectionNames = {}
            self.pendingReview = {}
            self.extra = {}
        }

        // Register an expected section name (without content yet)
        access(LibrarianActions)
        fun addSectionName(sectionTitle: String) {
            pre {
                self.sectionNames[sectionTitle] == nil: "Section name already registered"
            }
            self.sectionNames[sectionTitle] = true
            emit SectionNameAdded(documentId: self.id, sectionTitle: sectionTitle)
        }

        // Remove a section name (for repair flows or corrections)
        access(LibrarianActions)
        fun removeSectionName(sectionTitle: String) {
            pre {
                self.sectionNames[sectionTitle] != nil: "Section name does not exist"
            }
            self.sectionNames.remove(key: sectionTitle)
        }

        // Add a section directly — Admin path, bypasses Librarian review
        access(LibrarianActions)
        fun addSection(sectionTitle: String, section: Section) {
            pre {
                self.sectionNames[sectionTitle] != nil: "Section name not registered. Call addSectionName first."
            }
            self.sections[sectionTitle] = section
            emit SectionAdded(documentId: self.id, sectionTitle: sectionTitle)
        }

        // Submit a section for review — Librarian contribution flow
        // FIX (V1 bug): merges into existing pending map instead of replacing it,
        // so multiple librarians can submit for the same section concurrently.
        // FIX: use copy-modify-reassign for the inner dict (Cadence dict subscript
        // returns a copy, not a reference — mutations must be reassigned).
        access(LibrarianActions)
        fun submitSection(sectionTitle: String, section: Section, librarian: Address) {
            pre {
                self.sectionNames[sectionTitle] != nil: "Section name not registered"
            }
            var inner = self.pendingReview[sectionTitle] ?? {}
            inner.insert(key: librarian, section)
            self.pendingReview[sectionTitle] = inner
            emit SectionSubmitted(documentId: self.id, sectionTitle: sectionTitle, librarian: librarian)
        }

        // Approve a Librarian's section submission
        // FIX (V1 bug): pre checks pendingReview (not sections) — the whole
        // point is that the section is NOT yet in sections at approval time.
        // FIX: copy-modify-reassign the inner pending dict so removal persists.
        access(AdminActions)
        fun approveSection(sectionTitle: String, librarian: Address) {
            pre {
                self.sectionNames[sectionTitle] != nil: "Section name not registered"
                self.pendingReview[sectionTitle] != nil: "No pending submissions for this section"
                self.pendingReview[sectionTitle]![librarian] != nil:
                    "No submission from librarian: \(librarian.toString())"
            }
            // Copy inner dict, remove the approved entry, reassign
            var inner = self.pendingReview[sectionTitle]!
            let section = inner.remove(key: librarian)!!
            self.pendingReview[sectionTitle] = inner
            self.sections[sectionTitle] = section
            emit SectionApproved(documentId: self.id, sectionTitle: sectionTitle, librarian: librarian)
        }

        // Get a section — returns optional, no force-unwrap panic (FIX from V1)
        access(all) fun getSection(sectionTitle: String): Section? {
            if self.sections[sectionTitle] == nil {
                return nil
            }
            return self.sections[sectionTitle]!
        }

        // Remove a section
        // FIX (V1 bug): removes from both sections AND sectionNames
        access(LibrarianActions)
        fun removeSection(sectionTitle: String) {
            pre {
                self.sections[sectionTitle] != nil: "Section does not exist"
            }
            self.sections.remove(key: sectionTitle)
            self.sectionNames.remove(key: sectionTitle)
            emit SectionRemoved(documentId: self.id, sectionTitle: sectionTitle)
        }

        // Add a paragraph to a section
        // FIX (V1 bug): post uses >= 1 (V1 used > 1, panicking on first paragraph)
        access(LibrarianActions)
        fun addParagraph(sectionTitle: String, paragraph: String) {
            pre {
                self.sections[sectionTitle] != nil: "Section does not exist"
            }
            post {
                self.sections[sectionTitle]!!.paragraphs.length >= 1: "Paragraph was not added"
            }
            self.sections[sectionTitle]!!.addParagraph(paragraph: paragraph)
            emit ParagraphAdded(documentId: self.id, sectionTitle: sectionTitle)
        }

        // Remove the last paragraph from a section
        access(LibrarianActions)
        fun removeLastParagraph(sectionTitle: String) {
            pre {
                self.sections[sectionTitle] != nil: "Section does not exist"
                self.sections[sectionTitle]!!.paragraphs.length > 0: "Section has no paragraphs to remove"
            }
            self.sections[sectionTitle]!!.removeLastParagraph()
            emit ParagraphRemoved(documentId: self.id, sectionTitle: sectionTitle)
        }

        access(all) view fun getParagraph(sectionTitle: String, paragraphIndex: Int): String {
            return self.sections[sectionTitle]!!.getParagraph(index: paragraphIndex)
        }

        access(all) view fun getSectionTitles(): [String] {
            return self.sectionNames.keys
        }
    }

    // Librarian resource — community contributors
    access(all)
    resource Librarian {
        // FIX (V1): karma is now mutable and incremented when a submission is approved
        access(all) var karma: UFix64
        access(all) let approvedSections: {String: [String]}  // documentId → [sectionTitles]
        access(all) let pendingSections: {String: [String]}
        access(all) let extra: {String: AnyStruct}

        init() {
            self.karma = 0.0
            self.approvedSections = {}
            self.pendingSections = {}
            self.extra = {}
        }

        access(LibrarianActions)
        fun submitSection(documentId: String, section: Section) {
            // FIX: pre conditions run in view context in Cadence 1.0; documentExists
            // accesses account.storage and is not view-compatible. Use assert instead.
            assert(AlexandriaV2.documentExists(id: documentId), message: "Document does not exist: \(documentId)")
            let doc = AlexandriaV2.borrowDocumentLibrarian(id: documentId)
            doc.submitSection(
                sectionTitle: section.sectionTitle,
                section: section,
                librarian: self.owner!.address
            )
            if self.pendingSections[documentId] == nil {
                self.pendingSections[documentId] = []
            }
            self.pendingSections[documentId]!.append(section.sectionTitle)
        }

        // Called by Admin.approveSection to increment karma
        access(contract)
        fun incrementKarma(amount: UFix64) {
            self.karma = self.karma + amount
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
            assert(!AlexandriaV2.documentExists(id: id), message: "Document already exists: \(id)")

            let doc <- create Document(id, title, authors, contentType, summary, year, language, keywords)
            if metadata != nil {
                doc.extra["meta"] = metadata
            }

            let sanitized = AlexandriaV2.sanitizeId(id)
            let identifier = AlexandriaV2.docIdentifier(contentType: contentType, sanitizedId: sanitized)
            AlexandriaV2.account.storage.save(<- doc, to: StoragePath(identifier: identifier)!)

            AlexandriaV2.getCatalog().register(id: id, contentType: contentType)

            AlexandriaV2.borrowOrCreateTitleList(
                identifier: AlexandriaV2.typeIndexIdentifier(contentType: contentType)
            ).appendTitle(id)

            for author in authors {
                AlexandriaV2.borrowOrCreateTitleList(
                    identifier: AlexandriaV2.authorIndexIdentifier(author: author)
                ).appendTitle(id)
            }

            for keyword in keywords {
                AlexandriaV2.borrowOrCreateTitleList(
                    identifier: AlexandriaV2.keywordIndexIdentifier(keyword: keyword)
                ).appendTitle(id)
            }

            emit DocumentAdded(id: id, title: title, contentType: contentType)
        }

        /// Ingestion path: save document + catalog only (index via addToIndex in separate txs).
        access(AdminActions)
        fun addDocumentOnly(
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
            assert(!AlexandriaV2.documentExists(id: id), message: "Document already exists: \(id)")

            let doc <- create Document(id, title, authors, contentType, summary, year, language, keywords)
            if metadata != nil {
                doc.extra["meta"] = metadata
            }

            let sanitized = AlexandriaV2.sanitizeId(id)
            let identifier = AlexandriaV2.docIdentifier(contentType: contentType, sanitizedId: sanitized)
            AlexandriaV2.account.storage.save(<- doc, to: StoragePath(identifier: identifier)!)

            AlexandriaV2.getCatalog().register(id: id, contentType: contentType)

            emit DocumentAdded(id: id, title: title, contentType: contentType)
        }

        /// Append document id to one bucketed type / author / keyword TitleList shard (one shard per tx).
        access(AdminActions)
        fun addToIndex(id: String, indexType: String, value: String) {
            assert(AlexandriaV2.documentExists(id: id), message: "Document does not exist: \(id)")
            assert(value.length > 0, message: "Index value cannot be empty")

            let bucket = AlexandriaV2.indexBucket(id: id)
            if indexType == "type" {
                let shardId = AlexandriaV2.typeBucketIndexIdentifier(contentType: value, bucket: bucket)
                AlexandriaV2.borrowOrCreateTitleList(identifier: shardId).appendTitle(id)
                AlexandriaV2.ensureBucketRegistered(indexKind: "type", value: value, bucket: bucket)
            } else if indexType == "author" {
                let shardId = AlexandriaV2.authorBucketIndexIdentifier(author: value, bucket: bucket)
                AlexandriaV2.borrowOrCreateTitleList(identifier: shardId).appendTitle(id)
                AlexandriaV2.ensureBucketRegistered(indexKind: "author", value: value, bucket: bucket)
            } else if indexType == "keyword" {
                let shardId = AlexandriaV2.keywordBucketIndexIdentifier(keyword: value, bucket: bucket)
                AlexandriaV2.borrowOrCreateTitleList(identifier: shardId).appendTitle(id)
                AlexandriaV2.ensureBucketRegistered(indexKind: "keyword", value: value, bucket: bucket)
            } else {
                panic("AlexandriaV2: invalid indexType: ".concat(indexType))
            }
            emit IndexedInBucket(indexKind: indexType, value: value, id: id, bucket: bucket)
        }

        // Register a section name on a document (guides Librarians on expected content)
        access(AdminActions)
        fun addSectionName(documentId: String, sectionTitle: String) {
            AlexandriaV2.borrowDocumentLibrarian(id: documentId).addSectionName(sectionTitle: sectionTitle)
        }

        // Add a section directly — bypasses Librarian review (Admin ingestion pipeline)
        access(AdminActions)
        fun addSection(documentId: String, section: Section) {
            let doc = AlexandriaV2.borrowDocumentLibrarian(id: documentId)
            doc.addSection(sectionTitle: section.sectionTitle, section: section)
        }

        // Remove a section name (repair / correction flow)
        access(AdminActions)
        fun removeSectionName(documentId: String, sectionTitle: String) {
            AlexandriaV2.borrowDocumentLibrarian(id: documentId).removeSectionName(sectionTitle: sectionTitle)
        }

        // Remove a section from a document
        access(AdminActions)
        fun removeSection(documentId: String, sectionTitle: String) {
            AlexandriaV2.borrowDocumentLibrarian(id: documentId).removeSection(sectionTitle: sectionTitle)
        }

        // Approve a Librarian's section submission and increment their karma
        access(AdminActions)
        fun approveSection(documentId: String, sectionTitle: String, librarian: Address) {
            AlexandriaV2.borrowDocumentAdmin(id: documentId).approveSection(
                sectionTitle: sectionTitle,
                librarian: librarian
            )
            emit SectionApproved(documentId: documentId, sectionTitle: sectionTitle, librarian: librarian)
        }

        // Add an explicit citation link between any two document IDs
        // (also used to backfill citation links for existing Gutenberg books)
        access(AdminActions)
        fun addCitation(fromId: String, toId: String) {
            AlexandriaV2.getCitationIndex().addCitation(fromId: fromId, toId: toId)
            emit CitationAdded(fromId: fromId, toId: toId)
        }

        // Remove a citation link
        access(AdminActions)
        fun removeCitation(fromId: String, toId: String) {
            AlexandriaV2.getCitationIndex().removeCitation(fromId: fromId, toId: toId)
            emit CitationRemoved(fromId: fromId, toId: toId)
        }

        // Remove a document entirely (removes from storage, catalog, and type index)
        access(AdminActions)
        fun removeDocument(id: String) {
            assert(AlexandriaV2.documentExists(id: id), message: "Document does not exist: \(id)")
            let contentType = AlexandriaV2.getCatalog().getContentType(id: id)!
            let sanitized = AlexandriaV2.sanitizeId(id)
            let identifier = AlexandriaV2.docIdentifier(contentType: contentType, sanitizedId: sanitized)
            let doc <- AlexandriaV2.account.storage.load<@AlexandriaV2.Document>(
                from: StoragePath(identifier: identifier)!
            )!
            destroy doc
            AlexandriaV2.getCatalog().deregister(id: id)
            emit DocumentRemoved(id: id, contentType: contentType)
        }

        // Create a new Admin capability
        access(AdminActions)
        fun createAdmin(): @Admin {
            return <- create Admin()
        }
    }

    // Public query — V2 documents

    access(all)
    fun getDocument(id: String): &Document? {
        if !self.documentExists(id: id) {
            return nil
        }
        let contentType = self.getCatalog().getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        let identifier = self.docIdentifier(contentType: contentType, sanitizedId: sanitized)
        return AlexandriaV2.account.storage.borrow<&AlexandriaV2.Document>(
            from: StoragePath(identifier: identifier)!
        )
    }

    access(all)
    fun getDocumentSection(id: String, sectionTitle: String): Section? {
        // FIX: optional chaining on a method that returns Section? produces Section??
        // (double optional) — use explicit if let to keep return type Section?
        if let doc = self.getDocument(id: id) {
            return doc.getSection(sectionTitle: sectionTitle)
        }
        return nil
    }

    access(all)
    fun getDocumentParagraph(id: String, sectionTitle: String, paragraphIndex: Int): String? {
        if let doc = self.getDocument(id: id) {
            return doc.getParagraph(sectionTitle: sectionTitle, paragraphIndex: paragraphIndex)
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
            if let shard = AlexandriaV2.account.storage.borrow<&AlexandriaV2.TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentsByAuthor(author: String): [String] {
        if let path = StoragePath(identifier: self.authorIndexIdentifier(author: author)) {
            if let shard = AlexandriaV2.account.storage.borrow<&AlexandriaV2.TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentsByKeyword(keyword: String): [String] {
        if let path = StoragePath(identifier: self.keywordIndexIdentifier(keyword: keyword)) {
            if let shard = AlexandriaV2.account.storage.borrow<&AlexandriaV2.TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getIndexBuckets(indexKind: String, value: String): [String] {
        if let path = StoragePath(identifier: self.bucketRegistryIdentifier(indexKind: indexKind, value: value)) {
            if let reg = AlexandriaV2.account.storage.borrow<&AlexandriaV2.TitleList>(from: path) {
                return reg.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentsByTypeBucketed(contentType: String, bucket: String): [String] {
        if let path = StoragePath(identifier: self.typeBucketIndexIdentifier(contentType: contentType, bucket: bucket)) {
            if let shard = AlexandriaV2.account.storage.borrow<&AlexandriaV2.TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentsByAuthorBucketed(author: String, bucket: String): [String] {
        if let path = StoragePath(identifier: self.authorBucketIndexIdentifier(author: author, bucket: bucket)) {
            if let shard = AlexandriaV2.account.storage.borrow<&AlexandriaV2.TitleList>(from: path) {
                return shard.getTitles()
            }
        }
        return []
    }

    access(all)
    fun getDocumentsByKeywordBucketed(keyword: String, bucket: String): [String] {
        if let path = StoragePath(identifier: self.keywordBucketIndexIdentifier(keyword: keyword, bucket: bucket)) {
            if let shard = AlexandriaV2.account.storage.borrow<&AlexandriaV2.TitleList>(from: path) {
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

    // Bridge — delegates to Alexandria.cdc for 14k+ existing books
    // All book queries go here; the new contract is the single entry point.

    access(all)
    fun getBook(title: String): &Alexandria.Book? {
        if !Alexandria.hasBook(title: title) { return nil }
        return Alexandria.getBook(bookTitle: title)
    }

    access(all)
    fun getBookChapter(title: String, chapterTitle: String): Alexandria.Chapter? {
        return Alexandria.getBookChapter(bookTitle: title, chapterTitle: chapterTitle)
    }

    access(all)
    fun getBookParagraph(title: String, chapterTitle: String, paragraphIndex: Int): String {
        return Alexandria.getBookParagraph(
            bookTitle: title,
            chapterTitle: chapterTitle,
            paragraphIndex: paragraphIndex
        )
    }

    access(all)
    fun getBookChapterTitles(title: String): [String] {
        return Alexandria.getBookChapterTitles(bookTitle: title)
    }

    access(all)
    fun getAllBookTitles(): [String] {
        return Alexandria.getAllBookTitles()
    }

    access(all)
    fun getBooksByAuthor(author: String): [String] {
        return Alexandria.getAuthor(author: author) ?? []
    }

    access(all)
    fun getBooksByGenre(genre: String): [String] {
        return Alexandria.getGenre(genre: genre) ?? []
    }

    access(all)
    fun hasBook(title: String): Bool {
        return Alexandria.hasBook(title: title)
    }

    access(all)
    fun getAllGenres(): [String] {
        return Alexandria.getAllGenres()
    }

    access(all)
    fun getAuthors(): [String] {
        return Alexandria.getAuthors() ?? []
    }

    access(all)
    fun hasBooksBatch(titles: [String]): [Bool] {
        return Alexandria.hasBooksBatch(titles: titles)
    }

    // Private helpers

    access(self) fun getCatalog(): &DocumentCatalog {
        return AlexandriaV2.account.storage.borrow<&AlexandriaV2.DocumentCatalog>(
            from: AlexandriaV2.CatalogStoragePath
        ) ?? panic("AlexandriaV2: catalog not initialized — call setupCatalog() first")
    }

    access(self) fun getCitationIndex(): &CitationIndex {
        return AlexandriaV2.account.storage.borrow<&AlexandriaV2.CitationIndex>(
            from: AlexandriaV2.CitationIndexStoragePath
        ) ?? panic("AlexandriaV2: citation index not initialized — call setupCitationIndex() first")
    }

    access(self) fun borrowDocumentLibrarian(id: String): auth(LibrarianActions) &Document {
        assert(self.documentExists(id: id), message: "Document does not exist: \(id)")
        let contentType = self.getCatalog().getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        let identifier = self.docIdentifier(contentType: contentType, sanitizedId: sanitized)
        return AlexandriaV2.account.storage.borrow<auth(AlexandriaV2.LibrarianActions) &AlexandriaV2.Document>(
            from: StoragePath(identifier: identifier)!
        ) ?? panic("AlexandriaV2: Document not found in storage: \(id)")
    }

    access(self) fun borrowDocumentAdmin(id: String): auth(AdminActions) &Document {
        assert(self.documentExists(id: id), message: "Document does not exist: \(id)")
        let contentType = self.getCatalog().getContentType(id: id)!
        let sanitized = self.sanitizeId(id)
        let identifier = self.docIdentifier(contentType: contentType, sanitizedId: sanitized)
        return AlexandriaV2.account.storage.borrow<auth(AlexandriaV2.AdminActions) &AlexandriaV2.Document>(
            from: StoragePath(identifier: identifier)!
        ) ?? panic("AlexandriaV2: Document not found in storage: \(id)")
    }

    /// Get or create a TitleList shard at the given identifier path.
    access(self) fun borrowOrCreateTitleList(identifier: String): &TitleList {
        let path = StoragePath(identifier: identifier)!
        if let existing = AlexandriaV2.account.storage.borrow<&TitleList>(from: path) {
            return existing
        }
        AlexandriaV2.account.storage.save(<- create TitleList(), to: path)
        return AlexandriaV2.account.storage.borrow<&TitleList>(from: path)!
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
        return "AlexandriaV2_\(AlexandriaV2.account.address)_\(contentType)_\(sanitizedId)"
    }

    access(self) fun typeIndexIdentifier(contentType: String): String {
        // FIX: sanitize contentType so content types with spaces/special chars
        // (e.g. "science fiction") don't cause StoragePath(identifier:) to return nil
        return "AlexandriaV2_\(AlexandriaV2.account.address)_TypeIdx_\(self.sanitizeId(contentType))"
    }

    access(self) fun authorIndexIdentifier(author: String): String {
        return "AlexandriaV2_\(AlexandriaV2.account.address)_AuthorIdx_\(self.sanitizeId(author))"
    }

    access(self) fun keywordIndexIdentifier(keyword: String): String {
        return "AlexandriaV2_\(AlexandriaV2.account.address)_KeywordIdx_\(self.sanitizeId(keyword))"
    }

    access(self) fun indexBucket(id: String): String {
        let sanitized = self.sanitizeId(id)
        if sanitized.length <= 2 {
            return sanitized
        }
        let bytes = sanitized.utf8.slice(from: 0, upTo: 2)
        return String.fromUTF8(bytes) ?? sanitized
    }

    access(self) fun typeBucketIndexIdentifier(contentType: String, bucket: String): String {
        return "AlexandriaV2_\(AlexandriaV2.account.address)_TypeBIdx_\(self.sanitizeId(contentType))_b\(bucket)"
    }

    access(self) fun authorBucketIndexIdentifier(author: String, bucket: String): String {
        return "AlexandriaV2_\(AlexandriaV2.account.address)_AuthorBIdx_\(self.sanitizeId(author))_b\(bucket)"
    }

    access(self) fun keywordBucketIndexIdentifier(keyword: String, bucket: String): String {
        return "AlexandriaV2_\(AlexandriaV2.account.address)_KeywordBIdx_\(self.sanitizeId(keyword))_b\(bucket)"
    }

    access(self) fun bucketRegistryIdentifier(indexKind: String, value: String): String {
        return "AlexandriaV2_\(AlexandriaV2.account.address)_BucketReg_\(self.sanitizeId(indexKind))_\(self.sanitizeId(value))"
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

    // init
    init() {
        // Path literals — zero runtime cost (no string interpolation, no storage writes).
        // Storage.save() on this account (14k+ books in atree) alone costs ~9,700 CU,
        // which exceeds Flow mainnet's 9,999-CU deployment limit.
        // All resources are created lazily on first use in getCatalog() /
        // getCitationIndex(), and Admin is created via setup() after deployment.
        self.AdminStoragePath          = /storage/AlexandriaV2_544cb99cda05301a_Admin
        self.LibrarianStoragePath      = /storage/AlexandriaV2_544cb99cda05301a_Librarian
        self.CatalogStoragePath        = /storage/AlexandriaV2_544cb99cda05301a_Catalog
        self.CitationIndexStoragePath  = /storage/AlexandriaV2_544cb99cda05301a_CitationIndex
        self.UserPreferenceStoragePath = /storage/AlexandriaV2_544cb99cda05301a_UserPreferences
        self.UserPreferencePublicPath  = /public/AlexandriaV2_544cb99cda05301a_UserPreferences_Public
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
            AlexandriaV2.account.storage.borrow<&Admin>(from: AlexandriaV2.AdminStoragePath) == nil,
            message: "AlexandriaV2: admin already set up"
        )
        AlexandriaV2.account.storage.save(<- create Admin(), to: AlexandriaV2.AdminStoragePath)
    }

    // Step 2 — creates the DocumentCatalog (one save, ~9,899 CU).
    access(all) fun setupCatalog() {
        assert(
            AlexandriaV2.account.storage.borrow<&DocumentCatalog>(from: AlexandriaV2.CatalogStoragePath) == nil,
            message: "AlexandriaV2: catalog already set up"
        )
        AlexandriaV2.account.storage.save(<- create DocumentCatalog(), to: AlexandriaV2.CatalogStoragePath)
    }

    // Step 3 — creates the CitationIndex (one save, ~9,899 CU).
    access(all) fun setupCitationIndex() {
        assert(
            AlexandriaV2.account.storage.borrow<&CitationIndex>(from: AlexandriaV2.CitationIndexStoragePath) == nil,
            message: "AlexandriaV2: citation index already set up"
        )
        AlexandriaV2.account.storage.save(<- create CitationIndex(), to: AlexandriaV2.CitationIndexStoragePath)
    }
}
