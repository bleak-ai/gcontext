# NOAA Tides and Currents

What it does: Tides gets its tide predictions from the NOAA Tides and Currents API, for the tide stations of the United States.
How the project reaches it: the public HTTP API of NOAA, with no key and no account.
Rules: one request for each harbor each day is enough, because the predictions do not change during the day.
