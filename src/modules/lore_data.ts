// The story of UNKNW. Every name here is original to this game. It builds on what the
// game already says (the eleven minutes, the Room, Grid 07, the Echo, the Choir, the
// thirty-one returned) so the cutscenes, intel records and archive tell one story.
// `wave` is the wave that has to be cleared to recover an entry; 0 is open from the start.

export interface Chapter {
  id: string;
  wave: number;
  part: string;
  title: string;
  art: string;
  text: string[];
  quote: { who: string; line: string };
}

export const CHAPTERS: Chapter[] = [
  {
    id: "draw", wave: 0, part: "I · The Draw", title: "One Name From Every Block", art: "draw",
    text: [
      "Meridian, 2047. A district that falls behind on its debt does not pay in money. It pays one person a season. Breach Systems calls this the Intake, and it is broadcast live, because a draw nobody watches is just a kidnapping.",
      "The drum on the Founders' Steps holds a slip for every resident between seventeen and forty. Block 9 was eleven months behind. The host, Lucan Vey, rolled up his sleeve, smiled into the nearest lens and read your sister's name.",
      "Juno was seventeen by nineteen days. You said you would go in her place before you had decided to. The rules allow it. The Gallery loves it. Your approval rating was higher than anyone's before you reached the van.",
      "They promised what they always promise: survive the Grid, walk out through the Door, and your block is cleared for life. Nobody in Block 9 has ever met someone who walked out.",
    ],
    quote: { who: "Lucan Vey, Intake broadcast", line: "Isn't that beautiful? Isn't that exactly what we hoped somebody would do?" },
  },
  {
    id: "grid", wave: 0, part: "I · The Draw", title: "Grid 07", art: "grid",
    text: [
      "Your body lies in a cradle under the Steps with a lead at the base of the skull. Everything else about you is somewhere else: a lattice of light that draws itself around whoever is inside it.",
      "Grid 07 looks like a building site. Bare concrete, timber shuttering, a crane that never lifts anything. It is not unfinished by design. The Grid is compiled from what its occupants remember, and thirty-one people have not yet agreed on what the walls should look like.",
      "The things that come for you are programs. Siege Drones were written to retrieve assets from hazard sites. Somebody changed what counts as an asset. What they carry back out is you, a few minutes of you at a time.",
      "Above the sky there is an audience. When you fight well the score climbs, and Patrons send gifts down: a crate, a better barrel, a blessing from the statue in the plaza. Be entertaining. It is the only currency that spends in here.",
    ],
    quote: { who: "Containment voice", line: "Containment protocol active. Hold the relay." },
  },
  {
    id: "relay", wave: 0, part: "I · The Draw", title: "What The Relay Is For", art: "relay",
    text: [
      "The broadcast calls the relay an objective. Stand on it for seven seconds, keep the hostiles off, and the wave resolves. The Gallery thinks it is a scoring rule.",
      "It is an upload. Each time you hold it, something leaves the Grid: a few seconds of memory, copied somewhere Breach Systems does not look. The smell of your mother's kitchen. The number of the bus to the Steps. The way Juno says your name when she wants something.",
      "Somebody wired the relay this way. Somebody is collecting you, piece by piece, while the Drones are collecting you too. It is a race, and nobody told you that you were in it.",
    ],
    quote: { who: "The Echo", line: "Don't thank me. Hold it for seven seconds and remember something you like." },
  },
  {
    id: "thirtyone", wave: 3, part: "II · The Returned", title: "Thirty-One Names", art: "returned",
    text: [
      "The ones that come at you close and slow are not programs. Their movement is too uneven, and they make a sound no one would write.",
      "There is a roster on a site office wall that the Grid keeps redrawing. Thirty-one names, one per season, every one marked deceased and none marked buried. You are not on it. There is a blank line under the last entry, ruled and ready.",
      "When an occupant stops fighting, the Grid does not delete them. Deleting costs cycles. It takes what is left, gives it one instruction, and sends it back to meet the next name drawn. The Gallery calls them the Returned and cheers when they appear, because they remember some of them.",
      "One of them wears a Block 9 work jacket. Your block has sent someone before.",
    ],
    quote: { who: "Margin of the roster", line: "If I come back for you, don't hesitate. I will not be in there to mind." },
  },
  {
    id: "shadow", wave: 5, part: "II · The Returned", title: "The Operator Behind You", art: "shadow",
    text: [
      "The Cloned Ghost moves like you because it is you. The first time you went down, the Grid took a read while your heart was stopped, and it has been printing from that read ever since. Forty seconds a copy.",
      "It checks the corner you check. It breaks for the cover you would break for, half a second early, because it is not deciding anything.",
      "Which is how you learn something about yourself. Trial six stopped in a doorway with your head in its sights and did not fire for four seconds. There was a child's drawing taped to the frame. Whatever read they took, Juno was in it.",
      "The Gallery was not told why the feed cut to an advertisement.",
    ],
    quote: { who: "The Echo", line: "That one still has her. Which means so do you. Don't let them take the read again." },
  },
  {
    id: "minutes", wave: 9, part: "III · The Interval", title: "The Eleven Minutes", art: "clocks",
    text: [
      "Every tenth cycle the lights go out. Nine clocks on nine separate circuits stop in the same second and start in the same second, and the instruments inside the Grid agree that eleven minutes have passed.",
      "Outside, one minute has. The Grid runs fast: eleven to one. The interval is the minute in which Breach cuts the broadcast, rebuilds what you broke, and trims from your memory anything that would make the next cycle harder to sell.",
      "You are supposed to be switched off for it. Everyone is. That is why nothing was built to stop you from being awake, only something to make sure you regret it.",
      "You woke in the dark with a flamethrower on the floor in front of you. No program put it there.",
    ],
    quote: { who: "Dispatch channel 2", line: "Back. Eleven on the nose. Who logged eleven?" },
  },
  {
    id: "choir", wave: 10, part: "III · The Interval", title: "The Choir", art: "choir",
    text: [
      "Survivors call them angels because of the light. They are maintenance. Warden, Seraph and Cherub exist for one job: to make sure the interval passes with nobody watching it.",
      "The Warden marks the ground you are about to stand on. The Seraph leaves before it strikes and arrives beside you. The Cherub never touches you at all; it takes away the safe floor until the others can.",
      "Before they were processes they were templates, and templates come from reads. Listen when one of them falls. Under the tone there is a voice finishing a sentence it started a long time ago.",
      "They do not hate you. That is the worst part. You are a fault in a minute that was meant to be quiet, and they sing while they correct it.",
    ],
    quote: { who: "Note appended by the Echo", line: "Nobody outside the seal has noticed. You did. That's why I restarted you." },
  },
  {
    id: "architect", wave: 13, part: "IV · The Architect", title: "A Room For Keeping Things", art: "architect",
    text: [
      "Dr. Noor Halloran did not build an arena. She built a Room: thick walls, dry air, nothing on any shelf, a place to keep the memories of people who were dying so their families could visit.",
      "Her drawings show one door, rated to three tonnes and hinged outward against the fire code. The client objected. She wrote that fire was not her concern. An outward door cannot be barred from the corridor side. Whatever was inside could always leave.",
      "Breach Systems bought the Room when her funding ran out. They kept the walls, added a sky, and put a camera where the visitors used to sit. They could not move the door. It is compiled into the foundation, and every Grid since has been built around it.",
      "Noor's licence was revoked the same week. The statue in the plaza has her hands. Vey's designers thought that was a lovely touch.",
    ],
    quote: { who: "Drawing 6.14, unsigned margin", line: "Client insists on the outward swing. Told him it fails code. He said fire wasn't the concern." },
  },
  {
    id: "first", wave: 16, part: "IV · The Architect", title: "Number One", art: "echo",
    text: [
      "The Echo has no carrier and no waveform. It is not speaking over anything. It is inside the one thing the instruments cannot measure, which is you.",
      "Her name was Wren Adair. Intake number one. She reached the Door on her ninety-ninth cycle with the whole city on its feet, opened it, and stepped into Grid 01, freshly compiled, with the score reset to zero.",
      "The broadcast showed her walking into daylight. It was rendered in advance. It is still the clip they play before every draw.",
      "She could have stopped fighting then. Instead she learned to hide in the interval, in the minute nobody watches, and to leave instructions for people who were not born when she was drawn. When she says you're late, she means she has been waiting since number two.",
    ],
    quote: { who: "Wren Adair", line: "When the seal opens, so does the room. Aim at the light. Not at me." },
  },
  {
    id: "depth", wave: 20, part: "V · The Depths", title: "Beneath The Under-Render", art: "depths",
    text: [
      "There are floors under this one. The Room sits at the first depth. Past the second junction of the perimeter the street repeats itself: a second depth, a loop cheap enough to run forever, where the Grid puts people who try to walk away.",
      "Below that is where the interval lives. The Under-render. The sky there is not on fire. That is simply what a sky looks like when nobody is paying to draw it.",
      "Each floor down, time runs faster against the world above and it gets harder to tell what you brought with you from what was planted. So Wren gave you one rule. In a real memory you can never quite remember the colour of Juno's front door. If it comes to you instantly, bright and certain, somebody drew it for you.",
      "Try it now. Then ask yourself how sure you are that you have only been in here one season.",
    ],
    quote: { who: "Wren Adair", line: "Doubt is the only thing they can't render. Keep some." },
  },
  {
    id: "door", wave: 30, part: "V · The Depths", title: "The Door", art: "door",
    text: [
      "Vey will offer it to you with the cameras up. Your block cleared. Your sister safe. A sunrise, very high resolution. All you have to do is walk through while the Gallery counts down.",
      "Every season the Door has opened onto a new Grid. It opens outward, the way Noor built it, so it was never the Door that lied. It was the corridor. Breach built a second Room around the first and hung the sky in it.",
      "What Wren needs is someone on the far side. Every second you have held the relay has been going there: to a cradle hall under the Steps, to a terminal, to a girl of seventeen who took a cleaning job in that building the week after you were drawn.",
      "Juno has been reading you back to yourself for thirty cycles. She has almost all of you. The last part is not something you can upload. You will have to carry it out, and to do that the whole Gallery has to be looking somewhere else.",
      "For eleven minutes, nobody is.",
    ],
    quote: { who: "Juno, on a dead channel", line: "I've got you. I've got most of you. Don't you dare wake up yet." },
  },
];

/** Short recovered memories, one per cleared wave. Shown in play and kept in the archive. */
export const MEMORIES: { wave: number; line: string }[] = [
  { wave: 1, line: "Juno, nine, insisting the bus to the Steps is faster if you stand up." },
  { wave: 2, line: "Your mother counting coins into a jar labelled RENT, then into one labelled JUNO." },
  { wave: 3, line: "A man on the next stair at the draw saying 'it's never your block twice'. He was wrong." },
  { wave: 4, line: "Vey's cufflinks. Little drums that turn." },
  { wave: 5, line: "The drawing: two stick people and a crane. You are the tall one. You are holding her hand." },
  { wave: 6, line: "The technician who fitted your lead whispering 'hold the relay, love', then pretending she hadn't." },
  { wave: 7, line: "Your own voice saying 'I'll go', and the half second where you wished you could take it back." },
  { wave: 8, line: "Juno not crying. Juno writing your intake number on her arm." },
  { wave: 9, line: "A wall clock in the cradle hall. Its second hand is crawling." },
  { wave: 10, line: "Singing. You have heard that tune. It was on your block's radio when you were small." },
  { wave: 11, line: "The smell of wet concrete behind the clinic where Noor Halloran used to work." },
  { wave: 12, line: "A woman's hands showing you a door hinge and saying 'see which way it goes'." },
  { wave: 13, line: "Juno at fourteen, explaining that nothing on the feed is live. You told her to hush." },
  { wave: 14, line: "A colour. Her front door. Blue? You are not sure. Good." },
  { wave: 15, line: "Thirty-two chairs in a waiting room. One of them is still warm." },
  { wave: 17, line: "Wren, laughing, very tired: 'Ninety-nine cycles and they gave me a balloon drop.'" },
  { wave: 20, line: "A badge on a grey smock. CLEANING STAFF. The photograph is Juno, older than she should be." },
  { wave: 25, line: "Someone holding your actual hand. It is cold in the hall and they will not let go." },
];

export interface Person {
  id: string; wave: number; name: string; role: string; art: string; bio: string; line: string;
}

export const PEOPLE: Person[] = [
  { id: "operator", wave: 0, name: "Intake 32", role: "You", art: "operator",
    bio: "Block 9. Volunteered. Loses a little of themself every interval and buys some of it back at the relay. The broadcast has given you a nickname you did not choose.",
    line: "I'll go." },
  { id: "juno", wave: 0, name: "Juno", role: "Your sister", art: "juno",
    bio: "Seventeen when her name was read. Notices what people would rather she did not. The only person in Meridian who is not watching the feed for entertainment.",
    line: "Say my name back to me, so I know you still can." },
  { id: "vey", wave: 0, name: "Lucan Vey", role: "Master of the Gallery", art: "vey",
    bio: "Host of the Intake for all thirty-two seasons and has not visibly aged in any of them. Believes, sincerely, that an audience is a form of love.",
    line: "Give them something to cheer." },
  { id: "wren", wave: 5, name: "Wren Adair", role: "The Echo", art: "echo",
    bio: "Intake 1. Reached the Door and found another Grid behind it. Lives in the interval now. Can restart a heart, cannot leave.",
    line: "You're late." },
  { id: "noor", wave: 13, name: "Dr. Noor Halloran", role: "Architect", art: "noor",
    bio: "Designed the Room to keep the memories of the dying. Lost it to Breach Systems, but not before she built in a door that only opens one way: out.",
    line: "Fire was not my concern." },
  { id: "warden", wave: 10, name: "Warden", role: "Choir · judgment", art: "warden",
    bio: "Marks the ground, then walks a barrage across your correction. It herds. It does not need to hit you if it can decide where you stand.",
    line: "Be still." },
  { id: "seraph", wave: 10, name: "Seraph", role: "Choir · passage", art: "seraph",
    bio: "Gone before the blow, beside you after it. Leaves an afterimage where you last looked, because it knows where you like to look.",
    line: "Behind." },
  { id: "cherub", wave: 10, name: "Cherub", role: "Choir · silence", art: "cherub",
    bio: "Closes the safe ground from the outside in and takes your breath and your reload together. Never strikes. Arranges.",
    line: "Hush now." },
];

export interface Depth {
  id: string; wave: number; name: string; rate: number; summary: string; detail: string;
}

/** `rate` is how many of this floor's seconds pass in one waking second. */
export const DEPTHS: Depth[] = [
  { id: "waking", wave: 0, name: "Depth 0 · The Cradle Hall", rate: 1, summary: "Where your body is",
    detail: "Under the Founders' Steps in Meridian. Rows of cradles, a cleaning cart, a clock that is telling the truth. Nothing you do in the Grid moves you here. Only what you carry out." },
  { id: "room", wave: 0, name: "Depth 1 · Grid 07", rate: 11, summary: "The Room and its plaza",
    detail: "The broadcast floor. Compiled from memory, watched by the Gallery, patrolled by retrieval programs. Eleven seconds here are one second above." },
  { id: "loop", wave: 3, name: "Depth 2 · The Perimeter", rate: 121, summary: "The street that repeats",
    detail: "Past the second junction: same corner, same three storefronts, lights on timers. Walk two hours and you arrive back at the seal without turning. It exists so that leaving feels like something you already tried." },
  { id: "under", wave: 10, name: "Depth 3 · The Under-render", rate: 1331, summary: "Where the interval lives",
    detail: "What the Grid looks like with nobody paying to draw it. The Choir lives here, and so does Wren. A lifetime at this depth is a lunch break upstairs." },
];

export const TIMELINE: { wave: number; when: string; what: string }[] = [
  { wave: 0, when: "2029", what: "Noor Halloran opens the Room to its first patients and their families." },
  { wave: 13, when: "2031", what: "Funding collapses. Breach Systems acquires the Room, the patents and the door it cannot remove." },
  { wave: 0, when: "2032", what: "The Meridian Debt Act. The first Intake is broadcast to nine million people." },
  { wave: 16, when: "2032", what: "Wren Adair reaches the Door. The city watches a pre-rendered sunrise." },
  { wave: 3, when: "2033–2046", what: "Thirty more names. Thirty more marked deceased. None marked buried." },
  { wave: 0, when: "2047", what: "Block 9 draws Juno. You take her place." },
  { wave: 9, when: "2047", what: "A blackout cycle. Somebody inside stays awake." },
  { wave: 20, when: "2047", what: "A cleaner on the night shift starts carrying a portable drive." },
];
