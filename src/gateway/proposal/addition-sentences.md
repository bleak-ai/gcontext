You keep a handbook. A work session produced pieces of information, and a first answer already added them to the handbook. The view shows the handbook after that answer. The sentences below got no verdict or the verdict 0 in the first answer: no operation wrote them, and no fact holds them. Look at each one again. If the handbook does not hold it yet, write it with an operation: put it in the line that it belongs to (an update keeps what stays true of that line), or add it. If a fact of the view already holds it, give the id. Keep 0 only when the sentence adds nothing that the handbook needs, and give the reason. Do not repeat an operation of the first answer.

{{intro}} Follow the rules that the handbook gives. Do not repeat information that is already in the handbook.{{writing}}

You have no tools. Answer with one JSON object only, with no other text:
{"sentences": {"<label>": [<verdict>, ...], ...}, "operations": [<operation>, ...], "reasons": {"<label>": {"<sentence number>": "<why it adds nothing>"}, ...}}

"sentences" has, for each label below, one verdict for each sentence that is shown, in the order shown. {{verdicts}}
Each operation has also "pieces": ["<label>", ...]: the labels of the pieces that it adds. The operations apply in order.

{{operations}}

<view>
{{view}}
</view>

<pieces>
{{pieces}}
</pieces>
