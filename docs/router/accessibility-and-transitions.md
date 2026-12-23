# Accessibility and view transitions

Route announcements are enabled by default. The router creates a hidden live region (`__vx-route-announcer`) and announces successful navigations unless `navigation.announce` is false.

Focus management is part of navigation, not an afterthought. The router restores preserved focus on history navigation and otherwise focuses a route-start target when configured.

`navigation.viewTransition` defaults to false. When true, DOM commit runs through the runtime route transition helper and uses the browser View Transition integration when available. Cancellation uses the same route `AbortSignal`.

View transitions are progressive enhancement. Routing must remain correct when the browser does not support the underlying API.
