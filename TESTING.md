# Verification report — email OTP edition

47 automated groups passed:
- 9 model and data validation checks
- 4 app rendering/guest isolation checks
- 13 sync operation/merge/validation checks
- 9 Appwrite SDK API contract tests with a mock SDK
- 12 mocked OTP and account controller integration tests, including wrong code, session restore, fresh browser, signout, offline changes and concurrent edits

Real email delivery and database permission enforcement require a deployed configured Appwrite project. The mock tests are not a substitute for those checks. The live Appwrite project, web hostnames, table column, verified-user CREATE-only permissions and row security are configured. The app explicitly shows Setup required if no backend has been configured. No real user email or progress is embedded in the source.

## Live issue correction
The Appwrite Web SDK is pinned to 29.0.0, whose createSession endpoint receives the OTP token under the legacy userId argument. SDK 30.0.0 renamed it to tokenId. The v6 code and regression tests enforce the actual 29.x calling convention. Live OTP session creation and progress restoration must still be rechecked with a real code.
