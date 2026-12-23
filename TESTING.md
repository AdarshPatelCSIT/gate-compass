# Verification report — email OTP edition

45 automated groups passed:
- 9 model and data validation checks
- 4 app rendering/guest isolation checks
- 13 sync operation/merge/validation checks
- 8 Appwrite SDK API contract tests with a mock SDK
- 11 mocked OTP and account controller integration tests, including wrong code, session restore, fresh browser, signout, offline changes and concurrent edits

Real email delivery and database permission enforcement require a deployed configured Appwrite project. The mock tests are not a substitute for those checks. The live Appwrite project, web hostnames, table column, verified-user CREATE-only permissions and row security are configured. The app explicitly shows Setup required if no backend has been configured. No real user email or progress is embedded in the source.
