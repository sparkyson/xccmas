import CryptoKit
import Foundation

guard CommandLine.arguments.count == 2 else { exit(2) }
let operation = CommandLine.arguments[1]
let input = FileHandle.standardInput.readDataToEndOfFile()
guard input.count >= 44 else { exit(2) }
let key = SymmetricKey(data: input.prefix(32))
let nonce: AES.GCM.Nonce
do {
    nonce = try AES.GCM.Nonce(data: input.subdata(in: 32..<44))
    let payload = input.subdata(in: 44..<input.count)
    let output: Data
    if operation == "encrypt" {
        let sealed = try AES.GCM.seal(payload, using: key, nonce: nonce)
        output = sealed.ciphertext + sealed.tag
    } else if operation == "decrypt", payload.count >= 16 {
        let box = try AES.GCM.SealedBox(nonce: nonce,
                                        ciphertext: payload.dropLast(16),
                                        tag: payload.suffix(16))
        output = try AES.GCM.open(box, using: key)
    } else {
        exit(2)
    }
    FileHandle.standardOutput.write(output)
} catch {
    fputs("AES-GCM operation failed: \(error)\n", stderr)
    exit(1)
}
