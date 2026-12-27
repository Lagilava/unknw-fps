// What Lucan Vey says while you play. One text per take: it is what is said and it is the subtitle.
//
// Every line answers something that has just happened, and he always wants something by it: that you go on, that the
// audience loves him, that you believe he cares. He never explains the show, the rules or the story, and nobody in the
// game ever talks like a guide to it. He is a slick, plain-spoken presenter with a politician's charm: he flatters like a man
// closing a sale, and now and then it slips for half a sentence. Never flirty, cooing or gushing (players called that "zesty"):
// no "darling", no remarks on how you look, no sighing "oh".
// "Not live" was heard as "not alive": give the word its television ("live on television").
// Recorded by src/scripts/audio/act-vey.py, which reads this file: keep it plain JSON after "export default".
// `weeks` are said once, at the start of that wave. Nothing before 44 may give Juno's death away, or say you may stop.
export default {
  "start": ["There you are. Forget the cameras. Just do what you do.", "Deep breath. The whole country's behind you."],
  "wave": [
    "Ready? Of course you are. That's why I believe in you.",
    "Quiet, please, everybody. You'll want to see this.",
    "Off you go, my friend. Show them how it's done.",
    "Same again, please. A bit closer to the cameras this time.",
    "You look tired. Don't worry, people love a fighter.",
    "Between you and me, you're the reason they tune in.",
    "They've all stayed up late for you. Don't let them down.",
    "I tell everyone the same thing. Never bet against this one."],
  "weeks": {
    "2": "And here they are again! Didn't I say they'd be back?",
    "5": "I had a bet with the sound man about you. I have never been so pleased to lose.",
    "13": "My wife asks about you every week. I tell her you're doing fine.",
    "26": "Halfway, my friend. I can't promise it gets easier, but I'll be right here.",
    "34": "Don't you worry about anything out here. You just think about you.",
    "37": "You're doing a great job. No reason. I just thought somebody should tell you.",
    "41": "Chin up. Big smile. Do it for her.",
    "45": "About last week. We all feel terrible. Now, shall we?",
    "47": "I say this to everybody, but I have grown very fond of you.",
    "49": "Don't you dare fall over now. I've already told them you'll win.",
    "52": "Whatever happens tonight, my friend, it's been an honour." },
  "clear": [
    "That was beautiful. Stay there a second. Let them see you.",
    "On your feet, everybody! Come on, they've earned it!",
    "I'm not crying. Somebody get me a tissue. A clean one.",
    "Do you hear that? That's all for you.",
    "See? And you were worried. I was never worried.",
    "Perfect. Could you do that every week for me?",
    "I've got a lump in my throat. I really have. Right, are we in the adverts?"],
  "low": [
    "No. No, no, no. Camera two, get in close.",
    "You're hurt. I can hardly watch. Are we getting this?",
    "Stay with me. Please. Just until the break.",
    "That looks bad. You're so brave. Keep going.",
    "Don't give up on us now. Not in front of everybody."],
  "streak": [
    "Look at that. Just look at that!",
    "Again. Do that again!",
    "Slow down, I can't keep up!",
    "That's my champion!",
    "Did you see their faces? You were made for this."],
  "relay": ["Stay there. Right there. This is good television.", "Nearly. Nearly. Hold on for me.", "Don't you move. Every camera's on you."],
  "hiding": [
    "Where have you gone? I've got five cameras pointing at a wall.",
    "Don't be shy. Come out where we can see you.",
    "I know you're frightened. Be frightened over there, by the lights."],
  "plea": [
    "No, no. Pick the gun up. You're doing so well.",
    "What are you doing? Don't stop now. Everybody's watching.",
    "Please don't do this to me. We're live on television. Pick it up, and we'll say no more about it."],
  "plea_late": ["I know. I know you're upset. Pick it up, my friend. Do it for her."],
  "slow": ["How do you do that? Don't tell me. Do it again.", "Now that is clever. Everybody saw that, yes?"],
  "pack": ["That's more like it. Hold it up. Let them see it.", "Good choice. Go on, go and use it.", "Another one? The sponsors will be pleased."],
  "dark": {
    "10": "Nobody panic. We've lost the lights. We have not lost our star.",
    "20": "Did you like that? The lights were my idea.",
    "30": "Was that real? That was real! Nobody touch anything. Keep filming!",
    "40": "They're all around you. Don't tell me where. I want to be surprised.",
    "50": "You broke my lights. I'm not angry. Do you know how good that looked?" },
  "grid": ["Lights. Thank you. And there you are. You had us worried.", "And we're back! Tell me you kept filming. Tell me somebody kept filming."],
  "back": ["There you are. I kept your place.", "Don't do that to me. I thought you'd gone."],
  "again": ["You came back. I knew you would.", "I told them. I said, give it a minute, they'll be back."],
  "death": [
    "No. That's broken my heart. Same time next week, everybody.",
    "No. No, not that one. I liked that one.",
    "Give them a big hand. Come on, louder than that. Now, who's next?",
    "What a shame. They were so close. Well, not that close.",
    "I'm so sorry, my friend. You were wonderful. Can someone clear the floor?"]
}
