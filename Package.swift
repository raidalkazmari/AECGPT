// swift-tools-version:5.7
// حزمة للاختبارات فقط: تختبر قراءة المحادثات والتنسيق على GitHub بدون Mac.
// التطبيق نفسه يُبنى من project.yml.
import PackageDescription

let package = Package(
    name: "AboFahadCore",
    targets: [
        .target(
            name: "AboFahadCore",
            path: "Shared",
            exclude: ["ChatSnapshot.swift"],
            sources: ["ChatMessage.swift", "ConversationParser.swift", "Markdown.swift"]
        ),
        .testTarget(
            name: "AboFahadCoreTests",
            dependencies: ["AboFahadCore"],
            path: "Tests/AboFahadCoreTests"
        ),
    ]
)
