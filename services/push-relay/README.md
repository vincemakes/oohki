# The relay that calls the phones

Apple wakes an app that is closed only for whoever has the app's push key, and that key cannot be in every copy of Oohki. So a
computer hands its notices to this [Cloudflare Worker](https://developers.cloudflare.com/workers/), and this hands them to Apple.
Why it is as it is: [ADR 0048](../../docs/adrs/0048-a-phone-is-called-while-its-app-is-closed.md).

What a notice says is sealed for the phone, and cannot be read here. The Worker keeps, for each phone, the token that Apple knows it
by, a digest of its computer's secret, and when it was called. It writes no log.

| | |
|---|---|
| `POST /v1/phones` | `{ token, sandbox }` makes a phone known, and gives its `id` |
| `POST /v1/phones/<id>/notices` | `{ kind, name, k }` calls it: `waits` with a sound, `news` and `over` without |
| `DELETE /v1/phones/<id>` | It is not to be called any more |

Each of them with `Authorization: Bearer <the computer's secret>`. The tests are in `test/push-relay.test.ts`, and run with the
others. Apple is a stand-in there.

## To run one of your own

You need an app id of your own, and for it a push key from Apple (a file ending in `.p8`). The app id stands in `wrangler.jsonc` as
`APNS_TOPIC`.

```sh
cd services/push-relay
npx wrangler secret put APNS_KEY       # what is in the .p8 file
npx wrangler secret put APNS_KEY_ID
npx wrangler secret put APNS_TEAM_ID
npx wrangler deploy
```

Then start Oohki with `OOHKI_PUSH_RELAY` set to the address that the last line prints.
