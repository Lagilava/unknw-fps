// What Lucan Vey says while you play. One text per take: it is what is said and it is the subtitle.
//
// Every line answers something that has just happened, and he always wants something by it: that you go on, that the
// audience loves him, that you believe he cares. He never explains the show, the rules or the story, and nobody in the
// game ever talks like a guide to it. He is a slick, plain-spoken presenter with a politician's charm: he flatters like a man
// closing a sale, and now and then it slips for half a sentence. Never flirty, cooing or gushing (players called that "zesty"):
// no "darling", no remarks on how you look, no sighing "oh".
// He talks, he does not announce: whole spoken sentences with a turn in them, never a row of two-word ones. Strings of
// fragments came out stiff and robotic, and players could not tell what they were about. Each line must make sense to
// somebody who hears only that one.
// "Not live" was heard as "not alive": give the word its television ("live on television").
// Recorded by src/scripts/audio/act-vey.py, which reads this file: keep it plain JSON after "export default".
// `weeks` are said once, at the start of that wave. Nothing before 44 may give Juno's death away, or say you may stop.
export default {
  "start": [
    "There you are! Don't mind the cameras, just do what you do.",
    "All right, big breath. You've got the whole country rooting for you tonight."],
  "wave": [
    "Here they come. And honestly, I wouldn't want to be them.",
    "I was just telling everyone at home, if anybody can do this, you can.",
    "You look tired, my friend. But you always find a bit more, don't you?",
    "They've all stayed up late to watch you, so let's not send them to bed disappointed.",
    "You know, people stop me in the street to ask about you.",
    "Okay, here we go again. Same as last week, just a little bit bigger."],
  "weeks": {
    "2": "And they're back! I told you all they'd be back, didn't I?",
    "5": "Five weeks! Do you know, I had money on you not getting past three.",
    "13": "My wife asks after you every week, you know. I tell her you're doing just fine.",
    "26": "That's half the year done. I won't lie to you, the second half's harder, but I'll be here for all of it.",
    "34": "Listen, don't you worry about anything out there. You just think about tonight.",
    "37": "You're doing really well, you know. I just thought somebody ought to tell you.",
    "41": "Come on, chin up. She'll be watching, so give her a smile.",
    "45": "About last week. We're all very sorry, we really are. So, shall we get on?",
    "47": "I know I say this to everyone, but I've grown very fond of you.",
    "49": "Three more after this one. Don't you dare fall over now, I've told them all you'll make it.",
    "52": "Well, this is it, the last one. Whatever happens tonight, it's been an honour." },
  "clear": [
    "That was wonderful. Stay right there a second, let them have a look at you.",
    "Come on, everybody, up on your feet! They've earned it!",
    "Look at me, I'm actually crying. Can somebody find me a tissue before we're back on?",
    "Can you hear that? All that noise, that's for you.",
    "You see? And there you were, worrying. I never doubted you for a second. Well, maybe a second.",
    "You've no idea how happy you've just made me. You really haven't."],
  "low": [
    "Are you all right? You don't look all right. Can we get a camera closer, please?",
    "That looks really bad. Just hold on a bit longer, we're nearly at the break.",
    "Don't you give up on me now, not with everyone watching.",
    "I can hardly look. Keep going, though, you're doing brilliantly."],
  "streak": [
    "Did you see that? Tell me somebody got that on camera!",
    "Slow down, will you? I can't keep up!",
    "Look at that! Go on, do it again!",
    "Now that is why I love this job!"],
  "relay": [
    "That's it, stay right where you are, you're nearly there.",
    "Don't move, don't move. Just a few more seconds."],
  "hiding": [
    "Where have you gone? I've got five cameras pointing at an empty wall here.",
    "I know you're scared, I would be too. But nobody can see you back there.",
    "Come on out, please. There are a lot of people waiting for you."],
  "plea": [
    "No, no, don't put that down. You were doing so well.",
    "What are you doing? Everybody's watching. Come on, pick it back up.",
    "Please don't do this to me, not when we're live on television. Just pick it up, and we'll say no more about it."],
  "plea_late": [
    "I know. I know you're upset, I do. But pick it up, my friend. Do it for her."],
  "slow": [
    "How on earth do you do that? No, don't tell me, just do it again.",
    "Everybody saw that, didn't they? Please tell me everybody saw that."],
  "pack": [
    "Now that's more like it. Go on, hold it up so they can see.",
    "Good choice. I can't wait to see what you do with that.",
    "Another one? Well, I'm not going to stop you."],
  "dark": {
    "10": "Nobody panic, it's only the lights! Just stay where you are, we'll have them back in a minute.",
    "20": "What do you think? Turning the lights off was my idea.",
    "30": "Was that real lightning? That was real! Nobody stop filming, whatever you do!",
    "40": "They're all around you, aren't they? Don't worry. Well, worry a bit.",
    "50": "You shot my lights. I should be furious, but do you know how good that looked?" },
  "grid": [
    "There we are, lights! And you're still standing. You had me worried.",
    "And we're back! Please tell me somebody kept filming through all that."],
  "back": [
    "There you are. I was starting to think you'd gone home.",
    "Take your time, don't mind me. It's only the whole country waiting."],
  "again": [
    "You came back! I said you would. Nobody believed me, but I said you would.",
    "Right, where were we? You were winning, I think."],
  "death": [
    "No. I really thought you had it. Well, same time next week, everybody.",
    "What a shame. I liked that one, I really did.",
    "Give them a big hand, everybody. Come on, a bit louder than that.",
    "They were so close. Well, no, they weren't, but it felt close, didn't it?",
    "I'm so sorry, my friend, you were wonderful. Can somebody clear the floor, please?"]
}
