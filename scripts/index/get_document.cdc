import "AlexandriaIndex"

access(all)
fun main(id: String): &AlexandriaV3_1.Document? {
    return AlexandriaIndex.getDocument(id: id)
}