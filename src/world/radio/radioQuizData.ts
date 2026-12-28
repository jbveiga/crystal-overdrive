/**
 * @fileoverview Canonical Goldenrod Radio Tower 1F Radio Card quiz data.
 * @module world/radio/radioQuizData
 * @role Canonical Radio Tower Quiz Questions & Dialogue Texts
 * @exports QuizQuestion, RADIO_TOWER_QUIZ_QUESTIONS, RADIO_TOWER_QUIZ_TEXT
 * @layer world
 *
 * Source of truth: scripts/pokecrystal_raw/maps__RadioTower1F.asm
 * (RadioTower1FRadioCardWomanScript, lines 114-179, 286-383).
 */

export interface QuizQuestion {
  id: number;
  leadIn: string;
  prompt: string;
  correctAnswer: boolean; // true = YES, false = NO
}

export const RADIO_TOWER_QUIZ_TEXT = {
  offer:
    'We have a special quiz campaign on right now. Answer five questions correctly to win a RADIO CARD. Slide it into your POKéGEAR to play the radio anytime, anywhere. Would you like to take the quiz?',
  notTakingQuiz: 'Oh. I see. Please see me if you change your mind.',
  wrongAnswer: 'Oh, dear. Sorry, but you got it wrong. Please try again!',
  youWin: "Bingo! You got it! Congratulations! Here's your prize, a RADIO CARD!",
  receivedCard: (playerName: string) => `${playerName}'s POKéGEAR can now double as a radio!`,
  tuneIn: 'Please tune in to our radio shows.',
} as const;

export const RADIO_TOWER_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 1,
    leadIn: 'Question 1:',
    prompt: 'Is there a POKéMON that appears only in the morning?',
    correctAnswer: true,
  },
  {
    id: 2,
    leadIn: 'Correct! Question 2:',
    prompt: "Is this statement correct? You can't buy a BERRY at a MART.",
    correctAnswer: true,
  },
  {
    id: 3,
    leadIn: "Bull's-eye! Question 3:",
    prompt: 'Does HM01 contain the move FLASH?',
    correctAnswer: false,
  },
  {
    id: 4,
    leadIn: 'So far so good! Question 4:',
    prompt: 'Is FALKNER the VIOLET GYM LEADER who uses bird POKéMON?',
    correctAnswer: true,
  },
  {
    id: 5,
    leadIn: "Wow! Right again! Here's the final question:",
    prompt: "Do GOLDENROD GAME CORNER's slots have CHARMANDER on their reels?",
    correctAnswer: false,
  },
];
