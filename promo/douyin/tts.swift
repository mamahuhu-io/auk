// Chinese voiceover helper for the Auk Douyin promo.
//
// Uses AVSpeechSynthesizer so it can reach the installed premium/neural voices
// that the `say` CLI does not expose correctly (e.g. the premium Linfei voice).
//
//   swift promo/douyin/tts.swift --list
//   swift promo/douyin/tts.swift linfei out.wav "第一句。||第二句。"
//
// `||` inserts a short natural pause between segments.
import AVFoundation
import Foundation

struct VoiceInfo {
    let id: String
    let name: String
    let language: String
    let quality: String
}

func qualityName(_ q: AVSpeechSynthesisVoiceQuality) -> String {
    switch q {
    case .premium: return "premium"
    case .enhanced: return "enhanced"
    default: return "default"
    }
}

func chineseVoices() -> [VoiceInfo] {
    AVSpeechSynthesisVoice.speechVoices()
        .filter { $0.language.hasPrefix("zh") }
        .map { VoiceInfo(id: $0.identifier, name: $0.name, language: $0.language, quality: qualityName($0.quality)) }
}

let aliases: [(String, String)] = [
    ("linfei", "Linfei"),
    ("tingting", "Tingting"),
    ("meijia", "Meijia"),
    ("flo", "Flo"),
    ("eddy", "Eddy"),
    ("reed", "Reed"),
    ("sandy", "Sandy"),
    ("shelley", "Shelley"),
    ("rocko", "Rocko"),
]

func resolve(_ wanted: String) -> AVSpeechSynthesisVoice? {
    let voices = chineseVoices()
    let key = wanted.lowercased()

    // Exact identifier first.
    if let v = AVSpeechSynthesisVoice(identifier: wanted) {
        return v
    }

    // The premium neural voice reports a generic display name ("Voice 2"),
    // so resolve it by identifier.
    if key == "linfei" {
        let id = "com.apple.ttsbundle.gryphon-neural_Linfei_zh-CN_premium"
        if let v = AVSpeechSynthesisVoice(identifier: id) {
            return v
        }
    }

    var alias = wanted
    for entry in aliases {
        if entry.0 == key {
            alias = entry.1
        }
    }

    var nameMatch: VoiceInfo? = nil
    var idMatch: VoiceInfo? = nil
    var anyNameMatch: VoiceInfo? = nil
    for v in voices {
        let isCN = v.language == "zh-CN"
        let nameMatches = v.name.lowercased() == alias.lowercased()
        let idMatches = v.id.lowercased().contains(key)
        if isCN && nameMatches {
            if nameMatch == nil || v.quality == "premium" {
                nameMatch = v
            }
        }
        if isCN && idMatches {
            if idMatch == nil || v.quality == "premium" {
                idMatch = v
            }
        }
        if nameMatches {
            if anyNameMatch == nil || v.quality == "premium" {
                anyNameMatch = v
            }
        }
    }

    let chosen = nameMatch ?? idMatch ?? anyNameMatch
    if let m = chosen {
        return AVSpeechSynthesisVoice(identifier: m.id)
    }
    return nil
}

let args = CommandLine.arguments
if args.count >= 2 && args[1] == "--list" {
    for v in chineseVoices() {
        print("\(v.language) | \(v.name) | \(v.quality) | \(v.id)")
    }
    exit(0)
}

guard args.count >= 4 else {
    fputs("usage: tts.swift <voice|alias> <out.wav> <text> [rate] [pause]\n", stderr)
    fputs("       tts.swift --list\n", stderr)
    exit(2)
}

let wanted = args[1]
let outURL = URL(fileURLWithPath: args[2])
let text = args[3]
let rate = args.count >= 5 ? (Float(args[4]) ?? 0.47) : 0.47
let pause = args.count >= 6 ? (Double(args[5]) ?? 0.28) : 0.28

guard let voice = resolve(wanted) else {
    fputs("voice not found: \(wanted)\n", stderr)
    for v in chineseVoices() { fputs("  \(v.name) (\(v.quality), \(v.language)) \(v.id)\n", stderr) }
    exit(3)
}

let segments = text
    .components(separatedBy: "||")
    .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
    .filter { !$0.isEmpty }
guard !segments.isEmpty else {
    fputs("empty text\n", stderr)
    exit(4)
}

final class Delegate: NSObject, AVSpeechSynthesizerDelegate {
    var pending = 0
    var finished = false
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        pending -= 1
        if pending <= 0 { finished = true }
    }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) {
        pending -= 1
        if pending <= 0 { finished = true }
    }
}

let synth = AVSpeechSynthesizer()
let delegate = Delegate()
delegate.pending = segments.count
synth.delegate = delegate

var file: AVAudioFile?
var writeError: Error?

// Queue every segment; the synthesizer keeps them in order and applies the
// pre/post utterance delays between them.
for (index, segment) in segments.enumerated() {
    let u = AVSpeechUtterance(string: segment)
    u.voice = voice
    u.rate = rate
    u.pitchMultiplier = 1.0
    u.volume = 1.0
    u.preUtteranceDelay = index == 0 ? 0.05 : pause * 0.35
    u.postUtteranceDelay = index == segments.count - 1 ? 0.18 : pause
    synth.write(u) { buffer in
        guard let pcm = buffer as? AVAudioPCMBuffer, pcm.frameLength > 0 else { return }
        do {
            if file == nil {
                file = try AVAudioFile(forWriting: outURL, settings: pcm.format.settings)
            }
            try file?.write(from: pcm)
        } catch {
            writeError = error
        }
    }
}

// Keep the process alive until every queued utterance has finished.
let deadline = Date(timeIntervalSinceNow: 120)
while !delegate.finished && Date() < deadline {
    RunLoop.current.run(mode: .default, before: Date(timeIntervalSinceNow: 0.05))
}
if let writeError {
    fputs("write error: \(writeError)\n", stderr)
    exit(5)
}
if !delegate.finished {
    fputs("speech synthesis timed out\n", stderr)
    exit(6)
}
guard file != nil else {
    fputs("no audio produced\n", stderr)
    exit(7)
}
print("ok \(voice.name) [\(qualityName(voice.quality))] \(outURL.path)")
