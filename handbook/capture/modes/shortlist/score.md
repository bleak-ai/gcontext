# The score of a passage in the shortlist

A passage against a folder is a weighted sum, minus the drop line:

| Signal | Meaning | Applies |
| --- | --- | --- |
| role | 1 for a user passage. An agent passage counts less, and more near the end | Always |
| confirm | 1 for a user passage, and for the last agent message before a user message that accepts ("yes", "go ahead", not a question and not "ok, wait") | Always |
| read | 1 when the session read a file of the folder | Only when the session read a handbook file |
| topic | The mean of the best three facts of the folder | Only when the folder has facts |
| keep | Closeness to the keep line of the folder | Always |
| drop | Closeness to its drop line, taken off | Always |

A signal that cannot apply is left out and the others scale up. Without that, a new handbook could never pass the line, because `topic` and `read` need facts. A bare user message (3 words or fewer, or an image mark) is never a candidate.
