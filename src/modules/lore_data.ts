// The story of UNKNW, "The Ferry Job". Every name here is original to this game.
// One rule: every wave you survive, three years pass outside, and your sister gets older.
// It is told by people talking and writing, never by a narrator, and nothing here may tell
// the player that they can stop.
// `wave` is the wave that has to be cleared to recover an entry; 0 is open from the start.
import { LINE, junoAge, type LineId } from "./juno";

export interface Chapter {
  id: string;
  wave: number;
  part: string;
  title: string;
  art: string;
  /** What the reader is holding: who wrote or recorded it. */
  source: string;
  text: string[];
  quote: { who: string; line: string };
}

export const CHAPTERS: Chapter[] = [
  {
    id: "draw", wave: 0, part: "I · The Ferry", title: "Night Crossing", art: "draw",
    source: "Voice message from your phone. It stops when the bus reaches the studio.",
    text: [
      "Juno, it's me. I got the ferry job. Night crossings, so the signal's rubbish. Don't laugh. I know I get sick on the number 40.",
      "There's money Friday. Pay Mrs. Adeyemi first, all eight months, and don't let her tell you it's nine.",
      "And about Sunday. You're not a weight. I don't know why I said it, you came in singing and I",
    ],
    quote: { who: "Intake form, box 14", line: "Reason for volunteering (optional): rent." },
  },
  {
    id: "grid", wave: 0, part: "I · The Ferry", title: "Cue Cards", art: "grid",
    source: "Lucan Vey's cards for tonight, with pencil corrections.",
    text: [
      "CARD 3. Good evening, Meridian! All the way from Block 9. ~~Block 9, God help us.~~ Isn't that lovely.",
      "CARD 4. You know how it works. Every wave they hold, we pay. First the arrears. After that, whatever their people need. A wedding! A kitchen! Teeth!",
      "CARD 5. And while they're in there, out here the years go by. ~~Don't dwell on it.~~ Stay in, stay lively.",
      "(Margin: if the family asks to visit, say yes. It's very good for the numbers.)",
    ],
    quote: { who: "Lucan Vey, off air, microphone still live", line: "Don't tell me how old the sister is now. I don't want it in my head." },
  },
  {
    id: "relay", wave: 1, part: "I · The Ferry", title: "The Rent Book", art: "relay",
    source: "Mrs. Adeyemi's ledger, the page for number 12.",
    text: [
      "Eight months owing. No. Nine. I have counted it twice.",
      "Paid, the whole of it, by bank, in the small hours. Reference: FERRY.",
      "That child has no more got a job on a ferry than I have. I did not say so to the girl. She was eating chips out of the paper and not eating them.",
    ],
    quote: { who: "Underneath, later, in red", line: "It was nine." },
  },
  {
    id: "older", wave: 3, part: "II · Her Life", title: "On Her Fingers", art: "clocks",
    source: "Gallery control room chat.",
    text: [
      "DANA: she's twenty six",
      "REMI: who",
      "DANA: the sister. Block 9 is twenty one. she's twenty six",
      "REMI: don't do this on a live night",
      "DANA: she brought a packed lunch. she brought two.",
      "REMI: cut to the advert. CUT TO THE ADVERT",
    ],
    quote: { who: "Visitor log, column headed Relationship", line: "Big sister." },
  },
  {
    id: "chair", wave: 5, part: "II · Her Life", title: "The Empty Chair", art: "returned",
    source: "Mrs. Adeyemi, to whoever will listen, at the wedding.",
    text: [
      "He's a dentist. He has lovely hands and no conversation at all, which suits her, she was never going to let him have any.",
      "She put a chair out. I said, that is morbid. She said it's not morbid, they're not dead, they're on channel four.",
      "So I sat beside it. Someone had to tell it things. I told it about the Okafors and the man on the second floor. I told it she looked beautiful. It should hear that from somebody.",
    ],
    quote: { who: "Femi, at the end of the night", line: "Do I shake its hand? What do I do?" },
  },
  {
    id: "telly", wave: 7, part: "II · Her Life", title: "Someone In The Telly", art: "shadow",
    source: "School exercise book, age five. 'A Person In My Family.'",
    text: [
      "The person in my family is in the telly. They are my mum's little one but they are bigger than my cousin.",
      "They have a gun but it is a work gun.",
      "My mum says they were loud in the car. I was in the car. I did not hear them.",
    ],
    quote: { who: "Teacher, in green pen", line: "Lovely imagination! Can we talk at pick up?" },
  },
  {
    id: "song", wave: 9, part: "III · Later", title: "The Last Line", art: "choir",
    source: "Juno's notebook. The same page, many pens.",
    text: [
      "You came in while I was doing it. I'd got to the last line and you said it, and I shut my mouth, and then you were gone.",
      "I've tried it with different words. I've tried it in the bath. Femi says just finish the thing.",
      "If I finish it then it's a song and not the thing I was doing when you came in.",
    ],
    quote: { who: "Last pen", line: "Finished it. Flat on the top note. Typical." },
  },
  {
    id: "adeyemi", wave: 11, part: "III · Later", title: "Nine Months", art: "architect",
    source: "What Juno said at the service, written on the back of the order of it.",
    text: [
      "She told me I couldn't cook, and she was right. She told me Femi was boring, and she was right, and I kept him.",
      "My family paid her. Everybody should know that. In full, in one go.",
      "She'd want me to say it was nine months.",
    ],
    quote: { who: "In her will", line: "The chair from the wedding, to number 12." },
  },
  {
    id: "carpark", wave: 13, part: "III · Later", title: "The Car Park", art: "depths",
    source: "Studio gatehouse log.",
    text: [
      "14:05. Lady from number 12, blue car. Did not come in. Sat.",
      "14:40. Still sat. Took her a tea. She said she had a hair appointment to get to.",
      "15:10. She came in. She always does. Thirty five years and I've never seen her miss one all the way.",
    ],
    quote: { who: "Gatehouse, next shift", line: "Do we still charge her for parking?" },
  },
  {
    id: "door", wave: 20, part: "IV · After", title: "Blue", art: "door",
    source: "A decorator's receipt, and a note clipped to it.",
    text: [
      "One front door, strip and repaint. Customer's colour: blue. Noted on job: existing paint is brown, has been brown a long while.",
      "Customer says no, it was always blue, she'd like it put back how it was.",
      "Did it blue. She stood looking at it and seemed very pleased.",
    ],
    quote: { who: "Juno", line: "There. Now they'll know it." },
  },
  {
    id: "gran", wave: 22, part: "IV · After", title: "Gran Asked Me To", art: "echo",
    source: "Her granddaughter's phone.",
    text: [
      "I found the list. It says which days. It says bring something to eat even though you can't give it to them.",
      "It says don't tell them sad things, then it has about a page of sad things crossed out.",
      "At the bottom it says: you can stop whenever you like. It's underlined. I don't think that bit was for me.",
    ],
    quote: { who: "The list, line one", line: "Say your name, in case." },
  },
];

/** Her messages, in order: heard in play and kept in the archive. */
export const MEMORIES: { wave: number; who: string; line: string }[] = (Object.keys(LINE) as LineId[])
  .filter(id => LINE[id].wave)
  .map(id => {
    const { wave, who, text, after } = LINE[id];
    return { wave: wave!, who: who === "Juno" ? `Juno, ${junoAge(wave!)}` : who, line: after ? `${text} … ${after}` : text };
  });

export interface Person {
  id: string; wave: number; name: string; role: string; art: string; bio: string; line: string;
}

export const PEOPLE: Person[] = [
  { id: "operator", wave: 0, name: "Block 9", role: "You", art: "operator",
    bio: "Twenty one, and staying twenty one. Signed for eight months of rent and told your sister it was a job on the ferries. Gets sick on the number 40.",
    line: "Night crossings, so the signal's rubbish." },
  { id: "juno", wave: 0, name: "Juno", role: "Your sister", art: "juno",
    bio: "Seventeen when you left. Sings while other people are trying to read. Older every time you look up.",
    line: "Ferry job. You absolute liar." },
  { id: "vey", wave: 0, name: "Lucan Vey", role: "Your host", art: "vey",
    bio: "Never ages. The jacket changes; the words don't. Would very much prefer you did not stop.",
    line: "Stay in, stay lively." },
  { id: "adeyemi", wave: 1, name: "Mrs. Adeyemi", role: "Landlady", art: "noor",
    bio: "Owed eight months. Or nine. Stayed long after she had been paid.",
    line: "It was nine." },
  { id: "daughter", wave: 7, name: "Her daughter", role: "Your family", art: "juno",
    bio: "Grew up with somebody in the telly and was told to say hello.",
    line: "It's a work gun." },
  { id: "warden", wave: 10, name: "Warden", role: "The show's big act", art: "warden",
    bio: "Marks the ground and walks fire across it. Sent in when the ratings dip.", line: "" },
  { id: "seraph", wave: 10, name: "Seraph", role: "The show's big act", art: "seraph",
    bio: "Gone, then beside you.", line: "" },
  { id: "cherub", wave: 10, name: "Cherub", role: "The show's big act", art: "cherub",
    bio: "Takes the safe floor away, and your breath with it.", line: "" },
];

/** Outside, counted from the night you left. */
export const TIMELINE: { wave: number; when: string; what: string }[] = [
  { wave: 0, when: "That night", what: "You take the number 40 to the studio. You are sick twice." },
  { wave: 1, when: "3 years", what: "Mrs. Adeyemi is paid." },
  { wave: 3, when: "9 years", what: "Juno is older than you." },
  { wave: 5, when: "15 years", what: "Juno marries a dentist. There is a chair." },
  { wave: 7, when: "21 years", what: "Her daughter is told to say hello." },
  { wave: 9, when: "27 years", what: "She finishes the song." },
  { wave: 11, when: "33 years", what: "Mrs. Adeyemi dies, paid in full." },
  { wave: 18, when: "54 years", what: "The front door is painted blue." },
  { wave: 22, when: "66 years", what: "Somebody else starts doing the visits." },
];

/** Things lying about in Grid 07 that can be read where they are (story_beats.ts puts them there).
 *  `at` is world x, y, z; `ry` turns the face toward the reader. */
export interface Beat {
  id: string; place: string; title: string; look: "paper" | "chalk" | "screen" | "door" | "plate";
  at: [number, number, number]; ry: number; face: string[]; text: string[];
}

const QUARTER = Math.PI / 2;
export const BEATS: Beat[] = [
  { id: "drawing", place: "The yard, facing where you wake", title: "Taped at eye height", look: "paper",
    at: [-2.9, 1.35, 4], ry: 0, face: ["crane"],
    text: [
      "Crayon. A crane, and two stick people. One of them is wearing a crown.",
      "On the back, in an adult's hand: They drew you a job. Don't ask me why it has a crane. J.",
    ] },
  { id: "tally", place: "South-west block", title: "A count in nail scratches", look: "chalk",
    at: [-13, 1.4, 60], ry: Math.PI, face: ["|||| |||| ||||", "|||| |||| ||||", "|||| ||"],
    text: [
      "Strokes in bundles of five. Each bundle has a little 15 scratched over it.",
      "Fifteen years a bundle. Whoever was counting stopped partway through one.",
    ] },
  { id: "method", place: "South-east block", title: "Show notes", look: "paper",
    at: [16, 1.45, 60], ry: Math.PI, face: ["SHOW NOTES", "1. PAY THE FAMILY", "2. LET THEM VISIT", "3. KEEP THEM IN"],
    text: [
      "1. Pay the family. Pay them well, and early. 2. Let them visit. 3. Keep the player in.",
      "Across the bottom: if step 2 ever interferes with step 3, cut step 2. Underneath, in another pen: we can't, the audience loves them.",
    ] },
  { id: "cores", place: "Lift core A", title: "Visiting hours", look: "plate",
    at: [-31.4, 1.5, 0], ry: 0, face: ["VISITING HOURS", "2 PM to 4 PM", "Please do not shout"],
    text: [
      "A little brass plate screwed to raw concrete.",
      "PLEASE DO NOT SHOUT. Somebody has scratched underneath: why, they can't hear.",
    ] },
  { id: "kettle", place: "Lift core B", title: "A list", look: "paper",
    at: [31.4, 1.45, 0], ry: 0, face: ["WEDNESDAYS", "bring lunch", "talk about people", "not too long"],
    text: [
      "WEDNESDAYS. Bring lunch. Talk about people, not the news, the news goes off.",
      "Don't cry on the glass, it smears. Not too long. The not too long has been crossed out and written back several times.",
    ] },
  { id: "clocks", place: "North wall", title: "Chalk sum", look: "chalk",
    at: [-8, 1.7, -37.97], ry: 0, face: ["1 WAVE =", "3 YEARS OUT THERE"],
    text: [
      "ONE WAVE IS THREE YEARS OUT THERE.",
      "Below it a column of multiplications, each one bigger, done very carefully. The last is rubbed out with a sleeve.",
    ] },
  { id: "roster", place: "West wall", title: "Payments, number 12", look: "paper",
    at: [-64, 1.5, 60], ry: QUARTER, face: ["NUMBER 12", "rent  PAID", "teeth  PAID", "roof  PAID"],
    text: [
      "NUMBER 12. Arrears, paid. Pharmacy course, paid. Teeth, paid, at staff discount. Roof, paid.",
      "At the foot: beneficiary may end payments at any time by ending participation. Beneficiary has asked whether the player has been told. No.",
    ] },
  { id: "gate", place: "By the exits", title: "Sign-in sheet", look: "paper",
    at: [20, 1.45, 116], ry: Math.PI, face: ["VISITORS", "J. number 12", "J. number 12", "J. number 12"],
    text: [
      "The same name all the way down the page. The handwriting starts round and fast.",
      "By the bottom of the sheet each letter is drawn on its own.",
    ] },
  { id: "screen", place: "West End Market", title: "The chip shop screen", look: "screen",
    at: [-43.55, 2, 142], ry: QUARTER, face: ["LIVE TONIGHT", "BLOCK 9 HOLDS!", "stay in, stay lively"],
    text: [
      "You, from above, sound off. You look exactly the same.",
      "In the reflection on the glass somebody has stopped with their chips and is not eating them.",
    ] },
  { id: "pharmacy", place: "East Pharmacy", title: "A staff rota", look: "paper",
    at: [43.55, 1.5, 142], ry: -QUARTER, face: ["NIGHTS", "Mon  J.", "Tue  J.", "Thu  J."],
    text: [
      "Nights, all J. except Wednesdays.",
      "Wednesdays just says: visiting. Don't ask to swap.",
    ] },
  { id: "poster", place: "Civic Records", title: "Lost property", look: "paper",
    at: [-43.45, 1.5, 170], ry: QUARTER, face: ["FOUND", "ON NUMBER 40", "ONE PHONE"],
    text: [
      "FOUND on the number 40: one telephone, with an unsent message on it.",
      "Returned to number 12. Signed for by J., who did not listen to it at the counter.",
    ] },
  { id: "door", place: "Union Street", title: "Number 12", look: "door",
    at: [43.45, 0, 172], ry: -QUARTER, face: ["12"],
    text: [
      "Your front door, with no house behind it. Blue. Very fresh.",
      "At key height, where you always missed, the paint is scratched through. It is brown underneath.",
    ] },
  { id: "statue", place: "The square", title: "Plaque", look: "plate",
    at: [0, 0.95, 172.4], ry: Math.PI, face: ["LUCAN VEY", "Bringing families", "together"],
    text: [
      "LUCAN VEY. BRINGING FAMILIES TOGETHER.",
      "The date underneath has been replaced so often that the screw holes have worn through.",
    ] },
  { id: "barrier", place: "District Closed", title: "Chalk on the barrier", look: "chalk",
    at: [-12, 0.46, 228.84], ry: Math.PI, face: ["HAVE YOU", "EATEN?"],
    text: [
      "HAVE YOU EATEN, in yellow site chalk.",
      "Old chalk, gone over many times in the same place, by a hand that shakes a bit more at the top than at the bottom.",
    ] },
];
