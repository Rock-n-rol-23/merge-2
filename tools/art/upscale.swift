// Увеличение картинки встроенным масштабированием macOS (MetalFX Spatial): края вдвое резче, чем когда картину растягивает браузер.
// Собирает и вызывает build_scenes.py: upscale вход.png выход.png множитель
import Foundation; import Metal; import MetalFX; import CoreGraphics; import ImageIO; import UniformTypeIdentifiers
let a = CommandLine.arguments, src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil)!, im = CGImageSourceCreateImageAtIndex(src, 0, nil)!
let k = Double(a[3])!, w = im.width, h = im.height, W = Int(Double(w) * k), H = Int(Double(h) * k), cs = CGColorSpace(name: CGColorSpace.sRGB)!
let info = CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
var px = [UInt8](repeating: 0, count: w * h * 4)
px.withUnsafeMutableBytes { CGContext(data: $0.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: cs, bitmapInfo: info)!.draw(im, in: CGRect(x: 0, y: 0, width: w, height: h)) }
let dev = MTLCreateSystemDefaultDevice()!, q = dev.makeCommandQueue()!, d = MTLFXSpatialScalerDescriptor()
d.inputWidth = w; d.inputHeight = h; d.outputWidth = W; d.outputHeight = H; d.colorTextureFormat = .rgba8Unorm; d.outputTextureFormat = .rgba8Unorm; d.colorProcessingMode = .perceptual
let sc = d.makeSpatialScaler(device: dev)!
func tex(_ w: Int, _ h: Int, _ u: MTLTextureUsage, _ s: MTLStorageMode) -> MTLTexture { let t = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false); t.usage = u; t.storageMode = s; return dev.makeTexture(descriptor: t)! }
let i = tex(w, h, sc.colorTextureUsage, .shared), o = tex(W, H, sc.outputTextureUsage, .private), r = tex(W, H, .shaderRead, .shared)
i.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: px, bytesPerRow: w * 4)
let c = q.makeCommandBuffer()!; sc.colorTexture = i; sc.outputTexture = o; sc.inputContentWidth = w; sc.inputContentHeight = h; sc.encode(commandBuffer: c)
let b = c.makeBlitCommandEncoder()!; b.copy(from: o, to: r); b.endEncoding(); c.commit(); c.waitUntilCompleted()
var out = [UInt8](repeating: 0, count: W * H * 4); r.getBytes(&out, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0)
let g = out.withUnsafeMutableBytes { CGContext(data: $0.baseAddress, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: cs, bitmapInfo: info)!.makeImage()! }
let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, UTType.png.identifier as CFString, 1, nil)!; CGImageDestinationAddImage(dst, g, nil); CGImageDestinationFinalize(dst); print("\(w)×\(h) → \(W)×\(H)")
