import Foundation
import ImageIO
import UserNotifications

/// No app session or Firebase SDK is needed: only the short-lived thumbnail capability.
final class NotificationService: UNNotificationServiceExtension, URLSessionDataDelegate {
    private let queue = DispatchQueue(label: "co.allmydays.notification-photo")
    private let maxBytes = 1_000_000
    private var completion: ((UNNotificationContent) -> Void)?
    private var content: UNMutableNotificationContent?
    private var session: URLSession?
    private var bytes = Data()
    private var fileExtension: String?
    private var temporaryDirectory: URL?

    override func didReceive(_ request: UNNotificationRequest,
                             withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        queue.async {
            guard let mutable = request.content.mutableCopy() as? UNMutableNotificationContent else {
                contentHandler(request.content)
                return
            }
            self.completion = contentHandler
            self.content = mutable
            let options = mutable.userInfo["fcm_options"] as? [String: Any]
            guard let value = options?["image"] as? String, let url = URL(string: value), self.isAllowed(url) else {
                self.finish()
                return
            }
            let configuration = URLSessionConfiguration.ephemeral
            configuration.timeoutIntervalForRequest = 8
            configuration.timeoutIntervalForResource = 8
            configuration.urlCache = nil
            configuration.httpCookieStorage = nil
            configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
            let session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
            self.session = session
            session.dataTask(with: url).resume()
            self.queue.asyncAfter(deadline: .now() + 8) { self.finish() }
        }
    }

    private func isAllowed(_ url: URL) -> Bool {
        guard let configured = Bundle.main.object(forInfoDictionaryKey: "ReminderPreviewOrigin") as? String,
              let origin = URL(string: configured), origin.scheme == "https", origin.path.isEmpty || origin.path == "/",
              origin.user == nil, origin.password == nil, origin.query == nil, origin.fragment == nil,
              url.scheme == "https", url.host == origin.host, url.port == origin.port,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil else { return false }
        return url.path.range(of: "^/api/notifications/preview/[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]{43}$",
                              options: .regularExpression) != nil
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
        queue.async { self.finish() }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        queue.async {
            guard self.completion != nil, let response = response as? HTTPURLResponse,
                  response.statusCode == 200, let url = response.url, self.isAllowed(url),
                  response.expectedContentLength > 0, response.expectedContentLength <= Int64(self.maxBytes),
                  response.mimeType == "image/jpeg" || response.mimeType == "image/png" else {
                completionHandler(.cancel)
                self.finish()
                return
            }
            self.fileExtension = response.mimeType == "image/png" ? "png" : "jpg"
            completionHandler(.allow)
        }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        queue.async {
            guard self.completion != nil else { return }
            guard self.bytes.count + data.count <= self.maxBytes else { self.finish(); return }
            self.bytes.append(data)
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        queue.async {
            defer { self.finish() }
            guard self.completion != nil, error == nil, !self.bytes.isEmpty, let ext = self.fileExtension,
                  let image = CGImageSourceCreateWithData(self.bytes as CFData, nil),
                  let properties = CGImageSourceCopyPropertiesAtIndex(image, 0, nil) as? [CFString: Any],
                  let width = properties[kCGImagePropertyPixelWidth] as? Int,
                  let height = properties[kCGImagePropertyPixelHeight] as? Int,
                  width > 0, height > 0, width <= 4096, height <= 4096 else { return }
            do {
                let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
                self.temporaryDirectory = directory
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                let file = directory.appendingPathComponent("photo.\(ext)")
                try self.bytes.write(to: file, options: .atomic)
                self.content?.attachments = [try UNNotificationAttachment(identifier: "memory-photo", url: file, options: nil)]
            } catch {
                // A private photo/download error must never replace or duplicate the text notification.
            }
        }
    }

    override func serviceExtensionTimeWillExpire() {
        queue.async { self.finish() }
    }

    private func finish() {
        guard let handler = completion, let content = content else { return }
        completion = nil // All callbacks/timeout paths run on the same serial queue.
        session?.invalidateAndCancel()
        session = nil
        bytes.removeAll()
        handler(content)
        if let directory = temporaryDirectory { try? FileManager.default.removeItem(at: directory) }
        temporaryDirectory = nil
    }
}
