// Exercise the producer side of a macOS camera extension without installing a device.
import CoreMediaIO
import CoreVideo
import Foundation
import ImageIO

let width = 1280, height = 720
let duration = CMTime(value: 1, timescale: 24)

enum ProbeError: Error {
    case invalidFrame, pixelBuffer, invalidSample, staticVideo
}

func decode(_ data: Data) throws -> CVPixelBuffer {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
          CGImageSourceGetType(source) as String? == "public.png",
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
          image.width == width, image.height == height else { throw ProbeError.invalidFrame }

    var buffer: CVPixelBuffer?
    let attributes = [kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary] as CFDictionary
    guard CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, attributes, &buffer) == 0,
          let buffer, CVPixelBufferGetIOSurface(buffer) != nil,
          CVPixelBufferLockBaseAddress(buffer, []) == 0 else { throw ProbeError.pixelBuffer }
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    let layout = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue
    guard let base = CVPixelBufferGetBaseAddress(buffer),
          let context = CGContext(data: base, width: width, height: height, bitsPerComponent: 8,
                                  bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: layout)
    else { throw ProbeError.pixelBuffer }
    let rect = CGRect(x: 0, y: 0, width: width, height: height)
    context.setFillColor(gray: 0, alpha: 1)
    context.fill(rect)
    context.draw(image, in: rect)
    return buffer
}

func run() async throws {
    var request = URLRequest(url: URL(string: "ws://127.0.0.1:8765/stream")!)
    request.setValue("http://127.0.0.1:8765", forHTTPHeaderField: "Origin")
    let socket = URLSession.shared.webSocketTask(with: request)
    socket.maximumMessageSize = 4 * 1024 * 1024
    socket.resume()
    defer { socket.cancel(with: .normalClosure, reason: nil) }

    let clock = CMClockGetHostTimeClock()
    var format: CMIOExtensionStreamFormat?
    var firstPixels: Data?
    var moved = false
    var start = CMTime.invalid, previous = CMTime.invalid
    let count = 48
    for index in 0..<count {
        if index > 0 { try await socket.send(.string("next")) }
        guard case .data(let png) = try await socket.receive() else { throw ProbeError.invalidFrame }
        let buffer = try decode(png)
        if format == nil {
            let description = try CMVideoFormatDescription(imageBuffer: buffer)
            format = CMIOExtensionStreamFormat(formatDescription: description, maxFrameDuration: duration,
                                               minFrameDuration: duration, validFrameDurations: nil)
        }
        let pts = CMClockGetTime(clock)
        let timing = CMSampleTimingInfo(duration: duration, presentationTimeStamp: pts, decodeTimeStamp: .invalid)
        let sample = try CMSampleBuffer(imageBuffer: buffer, formatDescription: format!.formatDescription,
                                        sampleTiming: timing)
        guard sample.isValid, sample.dataReadiness == .ready, let pixels = sample.imageBuffer,
              index == 0 || sample.presentationTimeStamp > previous else { throw ProbeError.invalidSample }
        if index == 0 { start = pts }
        previous = pts
        if !moved {
            guard CVPixelBufferLockBaseAddress(pixels, .readOnly) == 0 else { throw ProbeError.pixelBuffer }
            defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
            guard let base = CVPixelBufferGetBaseAddress(pixels) else { throw ProbeError.pixelBuffer }
            var bytes = Data()
            for row in 0..<height {
                bytes.append(base.advanced(by: row * CVPixelBufferGetBytesPerRow(pixels))
                    .assumingMemoryBound(to: UInt8.self), count: width * 4)
            }
            if let firstPixels { moved = firstPixels != bytes } else { firstPixels = bytes }
        }
    }
    guard moved else { throw ProbeError.staticVideo }
    let rate = Double(count - 1) / (previous - start).seconds
    print(String(format: "48 moving 1280x720 BGRA samples, %.1f fps received", rate))
}

do {
    try await run()
} catch {
    print("Camera probe failed: \(error)")
    exit(1)
}
