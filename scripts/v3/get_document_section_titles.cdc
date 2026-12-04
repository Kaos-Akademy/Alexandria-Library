// get_document_section_titles.cdc
import "AlexandriaV3"

access(all)
fun main(id: String): [String] {
    return AlexandriaV3.getDocumentSectionTitles(id: id)
}