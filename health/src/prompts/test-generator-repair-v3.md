{{instructions}}

This is a repair run. The user message also holds "questions" (the set written before, numbered from 0) and "problems" (the rules of the whole set that it misses). Read what you need, then fix every problem with as few changes as possible: add new questions, and replace rejected sources or questions. Keep the correction links when replacing a question. All rules above apply to the new questions.
Your last message is one JSON object and nothing else:
{"drop":[numbers of questions to drop],"add":[new questions in the same form as above],"corrections":[outcomes for the corrections listed in the problems, in the same form as above, where "question" numbers count the old questions from 0 and then the added ones]}
