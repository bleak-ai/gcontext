# System

- Tides is one Node server that renders one page for each harbor.
- The server fetches the tide predictions of a harbor from NOAA once a day and keeps them in memory.
- The page has no client code beyond a small script that marks the current time on the tide curve.
