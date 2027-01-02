# Oohki on the iPhone

No Bot runs here. They, their files and what they remember stay on the computer; the phone answers, gives a task, looks and stops. It is paired in Oohki's settings, under Phone.

Open `Oohki.xcodeproj` with Xcode 26 or later. There are no packages to fetch. The tests:

```sh
xcodebuild test -project ios/Oohki.xcodeproj -scheme Oohki -destination 'platform=iOS Simulator,name=<one that you have>'
```

- `Known.swift` is what the computer says, the shapes of `PhoneEvent` in `src/app/api.ts`; `Link.swift` is the way there, and keeps what was written until it has arrived.
- `Figure.swift` draws the Bots as `src/web/figure.ts` does. Whoever changes one changes the other.
- `Made.swift` lists what the Bots made and opens it; `Held.swift` is what a page may do here, by the rules of `src/desktop/held.ts`. Whoever changes one looks at the other.
- `BotPage.swift` is one Bot, and a new one. What is asked of the computer there is held to ADR 0040 by the server.
- `Notices` is the extension that opens a notice before it is shown, while the app is closed. `Shared/Notice.swift` is in both, and opens what `seal` in `src/app/notices.ts` has sealed. `Bell.swift` is the app's side: whether it may call, and what is taken away when nothing waits any more (ADR 0048).
- `OohkiUITests` starts the app and touches it, against a computer that there is not (`Computer.swift`). It holds only what a unit test cannot see: what a tap shows, and what moves.
- `127.0.0.1` in a code is gone to without encryption, for the simulator. Every other address is https.
