// get_section.cdc
import "AlexandriaV3_1"

access(all)
fun main(id: String, sectionTitle: String): &AlexandriaV3_1.Section? {
    return AlexandriaV3_1.getSection(id: id, sectionTitle: sectionTitle)
}