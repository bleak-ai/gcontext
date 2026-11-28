# Connections

This folder holds one file for each third-party service or machine that {{name}} uses. Each service holds its own data. A file says what the service does, how the project reaches it, and its rules. It does not copy the data.

Files:

- (none yet)

Template of a connection file:

```
# <Service>

What it does: <one or two sentences>.
How the project reaches it: <the client, the env value names, the account or the machine>.
Rules: <limits, costs, and what not to do>.
```

A secret value never goes in a file: only the name of the env value that holds it.
