import AuthenticationServices
import Capacitor

/// Native Sign in with Apple. JS passes the SHA-256 hex of a fresh raw nonce; the raw nonce
/// goes to Supabase `signInWithIdToken`, which hashes it and compares it with the token's claim.
@objc(AllMyDaysAppleSignInPlugin)
public class AllMyDaysAppleSignInPlugin: CAPPlugin, CAPBridgedPlugin,
    ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "AllMyDaysAppleSignInPlugin"
    public let jsName = "AllMyDaysAppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCredentialState", returnType: CAPPluginReturnPromise)
    ]
    private var pendingCall: CAPPluginCall?

    @objc func authorize(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce"), nonce.count == 64 else {
            call.reject("A hashed nonce is required", "invalid_nonce")
            return
        }
        DispatchQueue.main.async {
            if self.pendingCall != nil {
                call.reject("Sign in with Apple is already in progress", "in_progress")
                return
            }
            self.pendingCall = call
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = nonce
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    /// Lets the app sign out when the user stops using Sign in with Apple in their Apple ID settings.
    @objc func getCredentialState(_ call: CAPPluginCall) {
        guard let userId = call.getString("userId"), !userId.isEmpty else {
            call.reject("An Apple user ID is required", "invalid_user")
            return
        }
        ASAuthorizationAppleIDProvider().getCredentialState(forUserID: userId) { state, error in
            if let error = error {
                call.reject(error.localizedDescription, "failed")
                return
            }
            let name: String
            switch state {
            case .authorized: name = "authorized"
            case .revoked: name = "revoked"
            case .notFound: name = "notFound"
            case .transferred: name = "transferred"
            @unknown default: name = "unknown"
            }
            call.resolve(["state": name])
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? UIWindow()
    }

    public func authorizationController(controller: ASAuthorizationController,
                                        didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = credential.identityToken,
              let identityToken = String(data: tokenData, encoding: .utf8) else {
            call.reject("Apple did not return an identity token", "missing_identity_token")
            return
        }
        var result: [String: Any] = ["identityToken": identityToken]
        if let codeData = credential.authorizationCode, let code = String(data: codeData, encoding: .utf8) {
            result["authorizationCode"] = code
        }
        // Apple shares the name only on the first authorization for this app.
        if let givenName = credential.fullName?.givenName { result["givenName"] = givenName }
        if let familyName = credential.fullName?.familyName { result["familyName"] = familyName }
        call.resolve(result)
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        let canceled = (error as? ASAuthorizationError)?.code == .canceled
        call.reject(canceled ? "Sign in with Apple was cancelled" : error.localizedDescription,
                    canceled ? "canceled" : "failed")
    }
}
