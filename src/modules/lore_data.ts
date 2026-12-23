// The story of UNKNW. Every name here is original to this game. It is told through forms,
// logs, notes and voice messages: people talking, not a narrator explaining. It builds on what the
// game already says (the eleven minutes, the Room, Grid 07, the Echo, the Choir, the
// thirty-one returned) so the cutscenes, intel records and archive tell one story.
// `wave` is the wave that has to be cleared to recover an entry; 0 is open from the start.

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
    id: "draw", wave: 0, part: "I · Before", title: "Household Consent", art: "draw",
    source: "Voice message, unsent. Recovered from your phone.",
    text: [
      "Juno, it's me. I got the ferry job. The night crossing, so I'll be away a while and the signal's rubbish out there. Don't laugh. I know I get sick on the number 40.",
      "There's money going into the account on Friday. It's an advance. They do advances. Pay Mrs. Adeyemi first, all eight months, and don't let her tell you it's nine.",
      "Also I'm sorry about Sunday. You're not a weight. I don't know why I said it. I'd just been reading the arrears letter and you came in singing and I",
      "Okay. That's not how I want to do that. I'll record it again.",
    ],
    quote: { who: "Intake form 7-B, box 14", line: "Reason for volunteering (optional): money." },
  },
  {
    id: "grid", wave: 0, part: "I · Before", title: "Cue Cards", art: "grid",
    source: "Lucan Vey's cards for the season 32 opening, with pencil corrections.",
    text: [
      "CARD 3. Good evening, Meridian. ~~Tonight another brave soul~~ Tonight we've got one from Block 9. Block 9! Haven't had you since, ooh. (Check. Was it the bicycle man? Do not say bicycle man.)",
      "CARD 4. They came to us of their own accord. No drum, no tears on the Steps. ~~For money.~~ For family.",
      "CARD 5. You at home know how it works. Stay in. Stay lively. Hold the marker when it lights. If you like what you see, send something down to them, it really does help.",
      "CARD 6. And if they make it to the Door, that's the arrears gone. Theirs and the whole stairwell's.",
      "(Margin, small: ask wardrobe about the grey tie. Ask Dana if the kid has people. If the kid has people, send flowers, not the cheap ones.)",
    ],
    quote: { who: "Lucan Vey, off air, microphone still live", line: "No, I mean it. I want this one to get somewhere." },
  },
  {
    id: "relay", wave: 0, part: "I · Before", title: "Seven Seconds", art: "relay",
    source: "Scratched into the underside of a site-office desk in Grid 07.",
    text: [
      "IF YOU ARE READING THIS you got under the desk, good, it's the one place the camera can't do your face.",
      "The marker. When you stand on it something goes OUT. Not points. Something of yours. I felt it go. It was the name of my primary school and then it was fine, I still had it, but somebody else had it too.",
      "I don't know who's catching. Somebody is. Stand there even when it's stupid to.",
      "Seven seconds. Think of something you'd want kept. Not something impressive. I wasted a whole one on a sunset and I don't even like them.",
    ],
    quote: { who: "Underneath, in different handwriting", line: "it was her. keep going. -W" },
  },
  {
    id: "thirtyone", wave: 3, part: "II · Inside", title: "Third Floor", art: "returned",
    source: "Your own account, spoken at the marker. The first long thing to get out.",
    text: [
      "One of the slow ones has a green work jacket with the elbow done in bicycle patch. I know the patch. I watched him do it.",
      "Mr. Achterberg. Third floor. He fixed my chain about forty times and never once took money, he took biscuits. We were told he moved to his daughter's.",
      "He makes that noise and comes at me with his hands open, the way he'd hold them out for the bike. I backed up the length of the yard. I kept saying it's me, it's me from number 12.",
      "I shot him. He's back next wave. I don't know which part of that is worse and I'd like somebody to write down that he never moved anywhere.",
    ],
    quote: { who: "Roster on the office wall, line 29", line: "ACHTERBERG, P. Deceased. Retained." },
  },
  {
    id: "shadow", wave: 5, part: "II · Inside", title: "Trial Six", art: "shadow",
    source: "Gallery control room chat, season 32.",
    text: [
      "DANA: copy six has stopped in the doorway.",
      "REMI: it's lagging. give it a sec",
      "DANA: it's not lagging, it's looking at the frame. what's on the frame",
      "REMI: nothing. site notice. ...there's a drawing. crane and two stick people. we didn't put that there",
      "DANA: it's got a clean shot. why hasn't it got a clean shot",
      "REMI: chat's noticing. cut to the advert. CUT TO THE ADVERT",
      "DANA: flagging the read for retake next time they go down.",
      "REMI: retake what exactly",
      "DANA: whatever made it do that.",
    ],
    quote: { who: "Ticket 32-118, closed", line: "Sentiment in template. Fix: take a newer template." },
  },
  {
    id: "minutes", wave: 9, part: "III · Nights", title: "Eleven On The Nose", art: "clocks",
    source: "Night log, cradle hall. Handwritten, because the terminals stop.",
    text: [
      "02:47. All nine wall clocks in Grid 07 stopped. Ours fine. Told to write 'equipment fault'. Fourth time I've written it.",
      "02:47 and ten seconds. Occupant 32 heart rate UP. Should be flat. They're all flat in the interval, that's the whole point of it.",
      "Rang the duty manager. Asked was it possible they're awake in there. He asked was it possible I was tired.",
      "02:48. Ours. One minute. Their clocks have come back showing 02:58.",
      "New cleaner was mopping by cradle 32. Young. Asked me what the numbers meant. Told her nothing love, it's asleep. I don't know why I said it, she could see the trace as well as I could.",
    ],
    quote: { who: "Same log, added later in another pen", line: "They were holding something in there. A flamethrower. We don't stock one." },
  },
  {
    id: "choir", wave: 10, part: "III · Nights", title: "Have You Eaten", art: "choir",
    source: "Your account, at the marker, after the first blackout.",
    text: [
      "They're lit from inside and they're enormous and I'd got ready to be frightened in a church sort of way.",
      "Then the big one bent over me and said, have you eaten.",
      "Not at me. It said it like it's said it ten thousand times to someone in a bed. Then it marked the floor and tried to burn me off it.",
      "The fast one says back in a minute. The one with the rings says shh, he's only just gone off.",
      "Somebody's mum, somebody's husband on his way to the car park, somebody sat up with a child. Who were they? Who took them and gave them this to do?",
    ],
    quote: { who: "W., on the dead channel", line: "Don't ask them anything. I did. One answered, and I still had to shoot her." },
  },
  {
    id: "architect", wave: 13, part: "IV · Before Breach", title: "Visiting Hours", art: "architect",
    source: "Dr. Noor Halloran, project diary.",
    text: [
      "March. Mrs. Oyelaran sat with her husband's recording for an hour. He asked if she'd eaten. She cried and said it's him. I went and washed my face.",
      "June. Sami is worse. I have started recording him at home. He complains about the cap, says it itches, says I only want him for data.",
      "January. Visited Sami in the Room. He was glad to see me. Then he asked where the door was. Then he asked again. It isn't him, I know that. It asked a third time.",
      "Changed the drawings. One door, hinged outward. The contractor says it fails fire code. If there is anything of anyone in there I am not having it shut in.",
      "I never tried opening it. What would I have done if nothing came out?",
    ],
    quote: { who: "Breach Systems, acquisition schedule, item 40", line: "Recordings (214), transferable. May be adapted for security use." },
  },
  {
    id: "first", wave: 16, part: "IV · Before Breach", title: "Number One", art: "echo",
    source: "Wren Adair, talking. She does not always know you are listening.",
    text: [
      "Ninety-nine cycles. They had balloons. I remember thinking, who's going to clear up all these balloons.",
      "Opened the door and it was the yard. Same crane. Score nought. And up on the big feed there's me walking off into the sunshine with my hair doing something it has never done.",
      "My dad will have watched that. He'll have been so pleased. That's the bit I can't, anyway.",
      "You're late. No, sorry. That's not you, is it, that was the boy. Twenty-something. I said it to him because he was late and then he was gone and I've kept saying it.",
      "What did you say your name was? Say it again. I want to get one of you right.",
    ],
    quote: { who: "Wren Adair", line: "When the seal opens, so does the room. Somebody told me that. It might have been me." },
  },
  {
    id: "depth", wave: 20, part: "V · Out", title: "The Front Door", art: "depths",
    source: "Wren's test, as she gave it to you. You have written it on your arm twice.",
    text: [
      "Right. Your front door at home. What colour.",
      "Don't be quick. If it comes straight up, bright, like a paint advert, somebody's handed it you. Real ones are a nuisance. Real ones you go, green? No, that was Nan's.",
      "It gets harder the further down you are. Past the second junction I had a whole childhood with a dog in it for about a week. Lovely dog. Never had a dog.",
      "I'm not saying throw out what you can't check. You'd have nothing. I'm saying know which ones you've checked.",
      "So. What colour? ...Blue. All right. You said that very fast.",
    ],
    quote: { who: "Wren Adair", line: "Sorry. I liked the dog too." },
  },
  {
    id: "door", wave: 30, part: "V · Out", title: "Blue", art: "door",
    source: "Voice message from Juno, played into cradle 32 on a cleaner's break.",
    text: [
      "Hi. It's me. Ferry job, yeah? You absolute liar. I watched you on the big screen in the chip shop with sauce down my front.",
      "I've got a drive. Every time you stand on that thing I catch what comes off it. I've got your school, your bad knee, Mr. Achterberg. I've got Sunday. You can stop apologising for Sunday, I've got about six of those.",
      "There were holes. I filled some in. I'm telling you because you'd want to know. Where you didn't have our door, I put blue. It's brown. It's always been brown. I wanted you to have one thing you could catch me on.",
      "If you get out and you're sure it was blue, then I don't know who I've made. I'll still make you tea.",
      "They're opening your Door on Friday. Don't walk through it for them. The clocks stop at quarter to three. I'll be here with the mop.",
    ],
    quote: { who: "Juno", line: "Say my name. Not for the drive. I just want to hear you do it." },
  },
];

/** Short recovered memories, one per cleared wave. Shown in play and kept in the archive. */
export const MEMORIES: { wave: number; line: string }[] = [
  { wave: 1, line: "Being sick off the back of the number 40, and Juno holding your bag at arm's length." },
  { wave: 2, line: "The arrears letter. You folded it into smaller and smaller squares until it wouldn't go." },
  { wave: 3, line: "Mr. Achterberg saying 'there you are, try that', and spinning the pedal backwards." },
  { wave: 4, line: "The intake nurse had a cold. She kept apologising while she shaved the back of your neck." },
  { wave: 5, line: "A drawing on the fridge. Juno gave you very long legs and herself a crown." },
  { wave: 6, line: "Burnt rice. Both of you eating it anyway, standing up, out of the pan." },
  { wave: 7, line: "'You're not a weight.' No. That is what you wish you had said. You said the other thing." },
  { wave: 8, line: "The pen at the consent desk didn't work. You had time to leave while they found another." },
  { wave: 9, line: "A mop bucket with one bad wheel, squeaking closer." },
  { wave: 10, line: "Your mum asking had you eaten, from the other room, not waiting for the answer." },
  { wave: 11, line: "Juno practising a deep voice to ring school as your dad. You haven't got one." },
  { wave: 12, line: "The smell of the stairwell after rain. Someone's cat. Someone's onions." },
  { wave: 13, line: "A man in the waiting room asking where the door was. You pointed. He asked again." },
  { wave: 14, line: "The front door. Blue. Very blue." },
  { wave: 15, line: "Flowers delivered to number 12 with a card: 'From all of us at the Gallery'. Expensive ones." },
  { wave: 17, line: "Wren getting the words of an advert jingle wrong and insisting she hasn't." },
  { wave: 20, line: "Scratches on a front door at key height, where you always missed. Brown paint under them." },
  { wave: 25, line: "Someone's hand, smelling of floor cleaner. Your thumb moves. They stop breathing to look." },
];

export interface Person {
  id: string; wave: number; name: string; role: string; art: string; bio: string; line: string;
}

export const PEOPLE: Person[] = [
  { id: "operator", wave: 0, name: "Intake 32", role: "You", art: "operator",
    bio: "Block 9, number 12. Signed for the household fee and told your sister it was a job on the ferries. Gets travel sick. Shoots better than anyone expected, including you.",
    line: "It's an advance. They do advances." },
  { id: "juno", wave: 0, name: "Juno", role: "Your sister", art: "juno",
    bio: "Seventeen. Sings while other people are trying to read. Took a night cleaning job she is too young for, in a building you would not want her in.",
    line: "Ferry job, yeah?" },
  { id: "vey", wave: 0, name: "Lucan Vey", role: "Host of the Intake", art: "vey",
    bio: "Thirty-two seasons. Sends flowers to every family and chooses them himself. Has never once visited the cradle hall, which is two floors under his dressing room.",
    line: "I want this one to get somewhere." },
  { id: "wren", wave: 5, name: "Wren Adair", role: "Intake 1", art: "echo",
    bio: "Got to the Door and found the yard again. Hides in the blackouts. Funny, short-tempered, muddles you up with people who are gone.",
    line: "You're late." },
  { id: "noor", wave: 13, name: "Dr. Noor Halloran", role: "Built the Room", art: "noor",
    bio: "Recorded dying patients so their families could visit. Recorded her husband too. Lost all of it in a debt sale and was struck off the same week.",
    line: "I am not having it shut in." },
  { id: "warden", wave: 10, name: "Warden", role: "Choir", art: "warden",
    bio: "Marks the ground and walks fire across it. Was recorded from somebody who fed people.",
    line: "Have you eaten?" },
  { id: "seraph", wave: 10, name: "Seraph", role: "Choir", art: "seraph",
    bio: "Gone, then beside you. Was recorded from somebody who did not say a proper goodbye.",
    line: "Back in a minute." },
  { id: "cherub", wave: 10, name: "Cherub", role: "Choir", art: "cherub",
    bio: "Takes the safe floor away and your breath with it. Was recorded from somebody sitting up with a child.",
    line: "Shh. He's only just gone off." },
];

export interface Depth {
  id: string; wave: number; name: string; rate: number; summary: string; detail: string;
}

/** `rate` is how many of this floor's seconds pass in one waking second. */
export const DEPTHS: Depth[] = [
  { id: "waking", wave: 0, name: "Depth 0 · The Cradle Hall", rate: 1, summary: "Where your body is",
    detail: "Two floors under the studio. Strip lights, a kettle, a mop with a bad wheel. Somebody turns you every four hours so you don't get sores." },
  { id: "room", wave: 0, name: "Depth 1 · Grid 07", rate: 11, summary: "The yard on the feed",
    detail: "The part with cameras. A building nobody finishes, because thirty-two people remember walls differently. Eleven seconds here are one upstairs." },
  { id: "loop", wave: 3, name: "Depth 2 · The Perimeter", rate: 121, summary: "The street that repeats",
    detail: "The same three shopfronts. Wren spent what felt like a year here and had a dog. It is very easy to be comfortable." },
  { id: "under", wave: 10, name: "Depth 3 · Under", rate: 1331, summary: "Where the blackouts go",
    detail: "Nothing is drawn unless somebody is remembering it. The patients' recordings were filed here when Breach bought the Room. Wren sleeps here, if that is what she does." },
];

export const TIMELINE: { wave: number; when: string; what: string }[] = [
  { wave: 0, when: "2029", what: "Noor Halloran opens the Room. Visiting hours are two to eight." },
  { wave: 13, when: "2031", what: "The Room is sold for debt: walls, door and 214 recordings." },
  { wave: 0, when: "2032", what: "First Intake. Lucan Vey wears a grey tie." },
  { wave: 16, when: "2032", what: "The city watches Wren Adair walk into the sunshine." },
  { wave: 3, when: "2046", what: "Mr. Achterberg, third floor, goes to live with his daughter. He has no daughter." },
  { wave: 0, when: "2047", what: "You sign form 7-B. The pen doesn't work the first time." },
  { wave: 9, when: "2047", what: "A night cleaner starts. Her references are forged." },
  { wave: 30, when: "Friday", what: "The Door." },
];

/** Things lying about in Grid 07 that can be read where they are (story_beats.ts puts them there).
 *  `at` is world x, y, z; `ry` turns the face toward the reader. */
export interface Beat {
  id: string; place: string; title: string; look: "paper" | "chalk" | "screen" | "door" | "clocks" | "plate";
  at: [number, number, number]; ry: number; face: string[]; text: string[];
}

const QUARTER = Math.PI / 2;
export const BEATS: Beat[] = [
  { id: "drawing", place: "The yard, facing where you wake", title: "Taped at eye height", look: "paper",
    at: [-2.9, 1.35, 4], ry: 0, face: ["crane"],
    text: [
      "Crayon. A crane and two stick people, one of them wearing a crown.",
      "On the back, in biro, an adult's hand: found this in the locker, coat pocket. Putting it where they'll walk past. Don't tell Dana.",
    ] },
  { id: "tally", place: "South-west block", title: "A count in nail scratches", look: "chalk",
    at: [-13, 1.4, 60], ry: Math.PI, face: ["|||| |||| ||||", "|||| |||| ||||", "|||| ||"],
    text: [
      "Thirty strokes, in bundles. Then a clean stretch of wall.",
      "Underneath, smaller: stopped counting. Later, in the same hand: started again. Didn't know I had.",
    ] },
  { id: "method", place: "South-east block", title: "Method statement, pour 3", look: "paper",
    at: [16, 1.45, 60], ry: Math.PI, face: ["METHOD STATEMENT", "1. POUR TO LEVEL 3", "2. ALLOW TO CURE", "3. STRIKE SHUTTERS"],
    text: [
      "1. Pour core to level 3. 2. Allow to cure. 3. Strike shutters.",
      "Across the bottom, pressed hard: there is no level 3. I have watched it pour forty times. Who is it for?",
    ] },
  { id: "cores", place: "Lift core A", title: "Visiting hours", look: "plate",
    at: [-31.4, 1.5, 0], ry: 0, face: ["VISITING HOURS", "2 PM to 8 PM", "Please keep your voice low"],
    text: [
      "A little brass plate that belongs in a clinic, screwed to raw concrete.",
      "VISITING HOURS 2 PM TO 8 PM. PLEASE KEEP YOUR VOICE LOW. The screws are new. The plate is not.",
    ] },
  { id: "kettle", place: "Lift core B", title: "Somebody's rota", look: "paper",
    at: [31.4, 1.45, 0], ry: 0, face: ["TURNING ROTA", "04:00  32", "08:00  32", "12:00  32  J?"],
    text: [
      "TURNING ROTA. Cradle 32. 00:00, 04:00, 08:00, 12:00, so they don't get sores.",
      "Every box is initialled. Lately they are all J, including the shifts that aren't a cleaner's job.",
    ] },
  { id: "clocks", place: "North wall", title: "Nine clocks", look: "clocks",
    at: [-8, 1.7, -37.97], ry: 0, face: ["2:47"],
    text: [
      "Nine clocks, nine different makes, every one stopped at thirteen minutes to three.",
      "Marker underneath: WE ARE NOT IN HERE FOR ELEVEN SECONDS. COUNT. Below it, another hand: got to 604. lost my place.",
    ] },
  { id: "roster", place: "West wall", title: "Roster, sheet 2", look: "paper",
    at: [-64, 1.5, 60], ry: QUARTER, face: ["ROSTER  2 of 2", "29 ACHTERBERG P.", "30 OKORO F.", "31 DUNN S.", "32"],
    text: [
      "29 ACHTERBERG P. Deceased. Retained. 30 OKORO F. Deceased. Retained. 31 DUNN S. Deceased. Retained.",
      "32. Active. Next of kin: sister, 17. Flowers: pre-ordered.",
    ] },
  { id: "gate", place: "By the exits", title: "Induction card", look: "paper",
    at: [20, 1.45, 116], ry: Math.PI, face: ["SITE INDUCTION", "ALL VISITORS", "SIGN OUT", "ON LEAVING"],
    text: [
      "ALL VISITORS MUST SIGN OUT ON LEAVING.",
      "The sheet under it has thirty-two names in the IN column. The OUT column has one: W. Adair. The time beside it is crossed out, hard enough to tear.",
    ] },
  { id: "screen", place: "West End Market", title: "The chip shop screen", look: "screen",
    at: [-43.55, 2, 142], ry: QUARTER, face: ["REPLAY  S32", "BLOCK 9 HOLDS!", "send something down"],
    text: [
      "The season 32 replay, sound off. You, on the marker, from above. The ticker says send something down, it really does help.",
      "In the reflection on the glass there is somebody in a cleaner's tabard with sauce down the front, not looking away.",
    ] },
  { id: "pharmacy", place: "East Pharmacy", title: "A prescription bag", look: "paper",
    at: [43.55, 1.5, 142], ry: -QUARTER, face: ["CRADLE HALL", "32 units", "signed: J."],
    text: [
      "Cradle maintenance sedative, 32 units, one each. Signed for by: J. Relationship to patient: none.",
      "One box has been opened and counted back in one short. Someone wants one occupant a little more awake than the others.",
    ] },
  { id: "poster", place: "Civic Records", title: "Missing person", look: "paper",
    at: [-43.45, 1.5, 170], ry: QUARTER, face: ["MISSING", "PIETER", "ACHTERBERG", "71"],
    text: [
      "MISSING. Pieter Achterberg, 71. Last seen on the Block 9 stairs carrying a bicycle wheel. If seen, please contact his daughter.",
      "Somebody has underlined daughter three times and written: HE HASN'T GOT ONE.",
    ] },
  { id: "door", place: "Union Street", title: "Number 12", look: "door",
    at: [43.45, 0, 172], ry: -QUARTER, face: ["12"],
    text: [
      "A front door with no house behind it. Blue. Very blue.",
      "At key height, where you always missed, the paint is scratched through. It is brown underneath.",
    ] },
  { id: "statue", place: "The square", title: "Plaque", look: "plate",
    at: [0, 0.95, 172.4], ry: Math.PI, face: ["WREN ADAIR", "INTAKE ONE", "She walked into the sunshine"],
    text: [
      "IN HONOUR OF WREN ADAIR, INTAKE ONE, WHO WALKED INTO THE SUNSHINE.",
      "Scratched under it with something sharp: no i didn't.",
    ] },
  { id: "barrier", place: "District Closed", title: "Chalk on the barrier", look: "chalk",
    at: [-12, 0.46, 228.84], ry: Math.PI, face: ["WHAT COLOUR IS", "YOUR FRONT DOOR"],
    text: [
      "WHAT COLOUR IS YOUR FRONT DOOR, in yellow site chalk.",
      "Smaller, underneath: don't answer quick. -W",
    ] },
];
