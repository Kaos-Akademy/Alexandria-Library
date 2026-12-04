// get_document_section_titles.cdc
import "AlexandriaV3_1"

access(all)
fun main(id: String): [String] {
    return AlexandriaV3_1.getDocumentSectionTitles(id: id)
}