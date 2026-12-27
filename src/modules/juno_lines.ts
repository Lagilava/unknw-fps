// Every line of the story, as it is shown: there are no voices, only these words (asked for).
// `say` is one subtitle at a time, or [subtitle, extra seconds to hold it]. "♪" marks what Juno sings.
// People here talk about the rent, the bus and their shoes, not about their feelings, and nobody ends a speech on a joke or
// a neat saying. Let them feel two things at once. Jokes and sayings were called cringey and corny.
// `wave` is the week the visit follows. `quote` picks the lines shown where there is room for one.
// The first letters of Juno's nine visits, in order, spell what the show will not let her say (CLAUDE.md, "The story").
export type Said = string | [text: string, hold: number];
export interface Line { who: string; wave?: number; quote?: number[]; say: Said[] }

const LINES = {
  // ── The first scene ──
  sunday_song: { who: "Juno", say: ["♪ Oh, who's that rowing in the dark?", "♪ It's cold black water, wind and rain and foam."] },
  sunday_you: { who: "You", say: ["Juno, not now. I'm trying to count.", ["I can't do this with you here.", 1.4]] },
  you_ferry: { who: "You", say: [
    "Hey. It's me.",
    "So, I got a job. On the ferries.",
    "I start tonight. I'm going to be away for a while.",
    ["A year.", 1],
    "They pay at the end. It'll cover the rent, all eight months.",
    "Mrs. Adeyemi's going to say it's nine. Don't argue with her.",
    "There's money in the biscuit tin. Go to school, okay?",
    ["And sorry about Sunday. I didn't mean it.", .8],
    ["You can sing in the house. I like it.", .8],
    ["You never got to the end of that song. How does it", .1]] },
  bus_stop: { who: "The bus", say: ["Next stop, Meridian Television Studios.", "If you are here for the show, please have your form ready."] },
  vey_welcome: { who: "Lucan Vey", say: [
    "Good evening. We're live from Meridian, and we have a new player.",
    "They're twenty-one, from Block 9. They're eight months behind with the rent, and there's a little sister at home.",
    "You all know how it works. One wave a week, for fifty-two weeks.",
    "Between shows we freeze them, so they don't move and they don't get any older.",
    "If they last the year, we pay everything they owe.",
    "If they don't, the family gets nothing.",
    "Let's wish them luck."] },
  vey_stop: { who: "Lucan Vey", say: ["No, pick the gun up. You're doing well.", "If you stop now, you get nothing. That's what you signed.", "Your sister needs that money."] },

  // ── The visits ──
  juno_1: { who: "Juno", wave: 1, quote: [2, 3], say: [
    "Look at you. They said you can hear me in there, but you can't move or talk.",
    "You left your phone on the bus. They rang me, so I've heard the message.",
    "The ferries. That's what you were going to tell me.",
    ["I found out from the TV in the chip shop.", .8],
    "I was waiting for my chips. I looked up, and it was you, with a gun.",
    "I haven't slept. I keep thinking somebody's going to ring and say you're dead.",
    "Families can come on Wednesdays. So I'll come on Wednesdays.",
    "I'm still angry with you. I'm not going to pretend I'm not."] },
  juno_2: { who: "Juno", wave: 2, quote: [3, 4], say: [
    "All the way here I was thinking what to say, and now I can't remember any of it.",
    "My teacher asked where you were. I said you were working on the ferries. I don't know why I said it.",
    "There are things I'm not allowed to tell you. If I do, they turn the sound off. So I have to be careful how I start.",
    "I put your shoes by the front door, for when you come home.",
    "They're the same brown as the door. I keep falling over them.",
    ["♪ Oh, who's that rowing in the dark? It's cold black water, wind and rain and foam.", .8],
    "There's one more line, but I don't want to sing it. Not since that Sunday.",
    "I'll come next Wednesday."] },
  juno_4: { who: "Juno", wave: 4, quote: [3], say: [
    "You were probably waiting for me last week. I had a test, and then Mrs. Adeyemi came up about the rent.",
    "So I rang your phone and told it instead. It's on the kitchen table. I keep it charged.",
    "I told Mrs. Adeyemi the show pays at the end of the year. She said she's got bills now.",
    "So I'm going to pay her a bit every week. I'll find the money. Don't worry about it.",
    "Everyone at school watches the show. There's a girl in my class with your face on her bag.",
    ["She asked me what you're like, and I didn't know what to say.", .8],
    "I'd better go. I'll try and come next week."] },
  juno_7: { who: "Juno", wave: 7, quote: [0, 1], say: [
    "I got a job.",
    "It's at the library, after school. I put the books back, mostly.",
    "Look, they gave me a badge.",
    "It's enough to pay Mrs. Adeyemi something every week. It's only until you're out.",
    "I know you did this for us.",
    ["But you didn't ask me. I would have said no.", 1.2]] },
  juno_11: { who: "Juno", wave: 11, quote: [4], say: [
    "Three weeks. I'm sorry. I get in from work, and I fall asleep in my coat.",
    "They've put me on the late shift. I lock up at ten, and then I get the last number 40 home.",
    "I fell asleep on it last week and missed our stop. I woke up at the depot.",
    "The driver knows me now. He comes and wakes me up when it's my stop.",
    ["It was your birthday on Sunday. You're twenty-two.", .8],
    "I bought a cake. I didn't know what else to do."] },
  juno_16: { who: "Juno", wave: 16, quote: [3, 4], say: [
    "Don't be angry with me.",
    "I've stopped going to school on Fridays. I work instead. It's nearly a week's rent.",
    "I can catch up. It's only Fridays.",
    "You used to come home late and tell me you'd already eaten.",
    ["You hadn't, had you?", 1.6],
    "Mrs. Adeyemi leaves a plate outside the door most nights. She says it's leftovers."] },
  juno_21: { who: "Juno", wave: 21, quote: [4], say: [
    "Oh, I know. I look awful. I've been up since five.",
    "I found my library badge in the fridge this morning. I don't remember putting it there.",
    "I was working out the rent last night, and somebody went past the window singing.",
    ["I wanted to scream at them. I actually got up.", 1.2],
    ["Then I thought about that Sunday. You must have been so tired.", .8],
    ["I'm not angry about it any more. I wanted you to know that.", 1]] },
  juno_26: { who: "Juno", wave: 26, quote: [3, 4], say: [
    "Well, I'm eighteen. Mrs. Adeyemi made a cake, and she put an extra candle on it for you.",
    "I had a really nice time. Then I felt bad about it.",
    "You're halfway. That's twenty-six weeks done, and twenty-six to go.",
    "I've started singing that song again, on the bus, when there's nobody else on it. I know how it ends now.",
    ["I'll sing you the last line when you get home. I'm not doing it in here.", 1]] },
  juno_31: { who: "Juno", wave: 31, quote: [2], say: [
    "Not long today. I start work at five.",
    "I know I keep missing weeks. I sit down for a minute, and then it's dark.",
    "I've got a calendar up in the kitchen. There are twenty-one weeks left on it.",
    "The rent's nearly paid. I give Mrs. Adeyemi the envelope, and she puts it in a drawer. She doesn't even count it.",
    "I think I've told you everything now. Everything I came to say.",
    ["Sorry. I'm just tired.", 1.4],
    "I'll see you Wednesday."] },

  // ── She stops coming ──
  nobody_36: { who: "Loudspeaker", wave: 36, quote: [0], say: ["Visiting time is over."] },
  vey_40: { who: "Lucan Vey", wave: 40, quote: [1], say: [
    "Hello. It's Lucan. I thought I'd come down myself.",
    "Your sister can't visit at the moment. She's got exams.",
    "She sends her love, and she says to keep going.",
    ["Twelve more weeks. Nobody has ever got this far.", .8],
    ["Nobody tells them until it's over. Is that clear?", 1]] },
  adeyemi_44: { who: "Mrs. Adeyemi", wave: 44, quote: [2], say: [
    "It's Mrs. Adeyemi, from downstairs.",
    "They told me to keep it cheerful, and I said I would. I can't.",
    ["Juno died. It was eleven weeks ago.", 2.6],
    "They didn't want you to know until the show was over. I've been asking them to let me in ever since.",
    ["She was on her way home from work, and", .1]] },
  sound_off: { who: "", say: [["(The studio has switched the sound off.)", 2.6]] },

  // ── Week 52 ──
  vey_win: { who: "Lucan Vey", say: [
    "That's it! That's fifty-two weeks!",
    "Nobody has ever done that before. We will pay everything they owe.",
    ["You can go home now.", .8]] },
  studio_off: { who: "Loudspeaker", say: ["And that's us off the air. Thank you, everybody.", ["You can turn the crowd off now.", .1]] },
  end_told: { who: "Mrs. Adeyemi", say: [
    "Don't sit up yet. Take your time.",
    "I said I would be the one to tell you about Juno.",
    "It was a Thursday, in week thirty-three. She had school, and then the late shift at the library.",
    ["She'd worked every night that week. I told her to have a night off, and she said she would next week.", .8],
    "She locked up at ten, and she went out to get the bus home.",
    ["She was so tired that she didn't look. She just stepped off the kerb.", .8],
    ["It was the number 40.", 1.6],
    ["It was the driver who used to wake her up. He stayed with her.", 1.2],
    ["They told me it was quick.", 1.8]] },
  end_money: { who: "Mrs. Adeyemi", say: ["The show has paid me your rent. It's in the drawer, with Juno's envelopes."] },
  end_free: { who: "Mrs. Adeyemi", say: ["The show won't give you anything. But you don't owe me any rent."] },
  end_rent: { who: "Mrs. Adeyemi", say: [
    ["Juno had already paid it. She brought me an envelope every week, and she brought the last one that morning.", 1],
    ["I told her I didn't want it. I took it, though. Every week.", 1.8]] },
  end_home: { who: "Mrs. Adeyemi", say: [
    "I haven't touched anything upstairs. Your shoes are by the front door, where she put them.",
    "Your phone's on the kitchen table. She kept it charged, and she used to ring it from work.",
    "I could hear it through my ceiling, ringing, when there was nobody in.",
    ["I still listen for it.", 1.8]] },
  bus_home: { who: "The bus", say: [["Next stop, Block 9.", 1.4]] },
  // Your phone. She rang it in the weeks when she couldn't come, and it has kept everything.
  phone_new: { who: "Your phone", say: [["You have nineteen new messages.", .6]] },
  phone_3: { who: "Your phone", say: ["Week 3, Wednesday."] },
  call_3: { who: "Juno", say: [
    "It's me. I know you can't pick up. I'm ringing because I missed today.",
    "I came third in the history test. I ran all the way home to tell somebody.",
    ["And then there was nobody in.", 1.2]] },
  phone_19: { who: "Your phone", say: ["Week 19, Sunday."] },
  call_19: { who: "Juno", say: [
    "I'm on my break. I haven't really got anything to say.",
    "I only rang to hear your message. The bit where you say you're not in.",
    ["I've rung it four times today.", 1.4]] },
  phone_28: { who: "Your phone", say: ["Week 28, Saturday."] },
  call_28: { who: "Juno", say: [
    ["I put two plates out just now. I wasn't even thinking.", .8],
    ["I haven't put yours back yet.", 1.8]] },
  phone_33: { who: "Your phone", say: [["Week 33, Thursday. Four minutes past ten at night.", 1]] },
  call_33: { who: "Juno", say: [
    "It's me. I've just locked up, and I'm at the bus stop.",
    ["I gave Mrs. Adeyemi the last envelope this morning. It's paid. All of it.", .6],
    "It was nine months, by the way. You said eight.",
    "I've been walking round all day wanting to tell you.",
    "I'm not working on Saturday. I'm going to sleep until about four.",
    ["I know I said I'd wait until you got home to sing you the end of it.", .4],
    ["But when you hear this, you'll be at home. So it counts.", 1.6]] },
  // The music under these three is story_message, one phrase of the tune for each: keep the lengths together.
  call_song: { who: "Juno", say: [
    ["♪ Oh, who's that rowing in the dark?", 4.2],
    ["♪ It's cold black water, wind and rain and foam.", 3.6],
    ["♪ Let go the oars, you're home.", 6]] },
  call_end: { who: "Juno", say: [["That's my bus.", .5], ["I'll see you", 0]] },
  phone_end: { who: "Your phone", say: [["You have no more messages.", 1]] },

  // ── If you put the gun down while she is alive ──
  alive_wake: { who: "Juno", say: [
    ["You're awake.", 1],
    "No, don't say anything. Let me talk first.",
    "You lied to me, and I had to find out from a TV.",
    "I stood at that window and talked to you, and I didn't know if you could hear any of it."] },
  alive_letters: { who: "Juno", say: [["I was trying to spell it out for you. One letter at a time.", .8]] },
  alive_heard: { who: "You", say: [["I heard you. I heard all of it.", 1]] },
  alive_home: { who: "Juno", say: ["We still owe the rent, you know.", ["Come on. We'll miss the bus.", .8]] },
  alive_song: { who: "Juno", say: [["♪ It's cold black water, wind and rain and foam.", 1], ["♪ Let go the oars, you're home.", 2.4]] },
} satisfies Record<string, Line>;
export default LINES;
