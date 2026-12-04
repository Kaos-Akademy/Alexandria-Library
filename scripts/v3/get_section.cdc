// get_section.cdc
import "AlexandriaV3"

access(all)
fun main(id: String, sectionTitle: String): &AlexandriaV3.Section? {
    return AlexandriaV3.getSection(id: id, sectionTitle: sectionTitle)
}