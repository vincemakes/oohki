# 0048 — A phone is called while its app is closed

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2027-01-01

## Context

On the computer the person is called when something waits for them, and when what they waited for has ended. The phone (0031) said
nothing unless its app was open. Work stood still for hours because of one yes.

Only Apple can wake an app that is closed. Apple takes notices from whoever has the app's push key, and that key cannot be given to
every copy of Oohki: whoever has it can call every phone. So something has to stand in between.

Two things were wrong on the computer itself. A goal at rest, which waits for the person's word (0044), and work for a goal that could
not go on said "Needs you" in the window, and neither called nor counted on the icon.

## Decision

1. **One list says what waits**, for the computer's notices, the number on its icon and the phone: a yes, a goal at rest that they
   do not know of, and what could not go on for a goal. What a chief said last and that its goal rests are one call.
2. **The phone is called when nobody is at the computer**: the screen is locked, or nothing was touched for two minutes. What came up
   while they were there, and still waits when they are gone, goes out then. Each is looked at once more right before it is sent.
   What they were told is not told again, also after a restart. While the app is open on the phone it hears by itself.
3. **Only what waits makes a sound.** An end is put into the list silently, if nobody has touched the computer since. What they have
   answered elsewhere takes the place of the notice that asked, silently. Questions (0028) are no notice: nothing stands still.
4. **A notice only reminds, and the computer counts.** Each one says how many wait now, and has a number that rises. One that arrives
   after a later one makes no sound and leaves the count alone. When the app is opened, what does not wait any more is taken out of the
   list and the count is set. Nothing can be approved or written on a notice: what would be done is not all to be seen there.
5. **What it says is sealed for that phone** (AES-256-GCM), with a key that the phone made and gave to its computer over their own way.
   An extension of the app opens it on the phone. If it cannot, the phone shows fixed words, such as "A Bot needs you."
6. **A relay of Oohki's own hands it to Apple** (`services/push-relay`, a Cloudflare Worker). It has the push key. It knows a phone's
   token, by what the computer's secret can be recognised, when it was called last, which of three kinds a notice is, and that two
   notices are about the same thing. It writes no log. A phone that nobody called for 90 days is forgotten. Ten notices a minute and
   sixty an hour go to a phone at most; the rest waits on the computer.
7. **A phone that is paired already need not be paired again.** Each time its app meets the computer it says how it can be called, or
   that it must not be, and the computer makes that known to the relay. What fails is tried again the next time. The phone never talks
   to the relay, and the relay's address is known to the computer only.
8. **The person turns it on**, on the phone. The app asks once, in a card that can be put away. Under Now it still says so while they
   are not called, with the way to the iPhone's Settings.
9. **Nothing of this is there without the window**, which alone knows whether somebody is at the computer, or without a relay. No
   address is set yet: `OOHKI_PUSH_RELAY` names one.

No Bot sees or does anything new.

## Consequences

- While the computer sleeps or Oohki is ended nobody is called. Nothing goes on then either.
- Apple promises no delivery. For a phone that is switched off it keeps only the latest one. The count in it is still right, and
  the rest is seen when the app is opened.
- Somebody who reads at the computer for two minutes without touching it is called on the phone.
- Tapping a notice opens that conversation. Without a way to the computer there are only the words of the notice.
- The relay can see that a phone is called, and when. Whoever runs it could keep that.
- Whoever builds the app themselves has another app in Apple's eyes, and needs a push key and a relay of their own.
- A phone belongs to one computer. Another that it is paired with takes it over at the relay, and the first stops calling.
