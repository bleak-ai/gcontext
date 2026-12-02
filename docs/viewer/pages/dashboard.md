# The Dashboard

The Dashboard shows how well an agent finds the guidance it needs in a project. The local gcontext viewer opens the full Context Health page through `#/project/<report folder>` or `#/home/<handbook>/dashboard`. The handbook bookmark opens the same project in gcontext. Both bookmarks and `context-health ui <project folder>` use the same local dashboard and saved data. When the dashboard is stopped, opening either route starts it.

Opening a newly registered project saves its Context Health settings. Read sessions or run an analysis from the project page when you are ready. Opening the page makes no model calls.

In the Context Health project settings, **Analyze when a Claude Code session ends** uses the existing gcontext session hook. The two apps share the analysis preference and the record of a running analysis. On the Dashboard, **Activity** shows the background run and lets you stop it or inspect its requests.

The project navigation stays visible in gcontext. Use **Context map** for the selected version or **View in session** to open the saved read or message. Browser Back returns to the Dashboard with its version, expanded finding, and scroll position. Projects without a handbook also have Dashboard, Context map, and History. The standalone Context Health dashboard keeps its own navigation.

The Context Health documentation covers the project page, reports, and benchmarks. [Context Health dashboard guide](https://github.com/bernatsampera/context-health#the-dashboard)
