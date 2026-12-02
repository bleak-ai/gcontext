# The texts that Copy for your agent copies on the Context map

Each part below is one text. context-pages.tsx reads this file and fills the blanks: {{list}} is the list, one line for
each item, and {{more}} is the line of the part "more" when the page has only the first part of a long list, else
nothing. The title of each part is its name in the code.

## unreached
No link from the start of a session reaches these context files of the project. For each file, add a link to it from the file that the agent reads for that kind of work, or remove the file if it is no longer true.{{more}}
{{list}}

## broken
These links in the context files of the project point to a file that does not exist. Fix each link, or remove it.{{more}}
{{list}}

## heavy
These are the largest context files of the project. For each one, check that the agent needs all of it. Move old parts out of it, or split it so that a piece of work reads only its part.{{more}}
{{list}}

## more
 This list is the first {{shown}} of {{total}}. Fix these first. The next report lists the rest.
