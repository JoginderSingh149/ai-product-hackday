// Default set: common early-career interview questions (no employer's real question bank).
export const questions = [
  'Tell me about yourself.',
  'Why do you want this job?',
  'What is your greatest strength?',
  'What is your greatest weakness?',
  'Tell me about a time you worked in a team.',
  'Describe a time you solved a difficult problem.',
  'Tell me about a time you made a mistake. What did you learn?',
  'How do you manage your time when you have several deadlines?',
  'Describe a time you dealt with a difficult person.',
  'Where do you see yourself in five years?',
];
export const comingSoon = ['Retail and hospitality', 'Office and administration', 'Software and data', 'Healthcare support'];
// What counts as evidence depends on the question. 'motivation' questions need specific reasons, not a past story.
export const kindOf = q => /\ba time\b/i.test(q) ? 'behavioural' : /yourself|why do you want|five years/i.test(q) ? 'motivation' : 'example';
export const asksForLearning = q => /what did you learn/i.test(q);
