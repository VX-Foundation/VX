# Data and collection widgets

DataTable, List and VirtualList are the data category.

Keep collection identity stable. Large collections should be paginated or virtualized where appropriate; avoid reconstructing expensive derived collections on every update.

`VirtualList` represents a contract for bounded rendering work, but application behavior still depends on the actual data/rendering integration in use. Verify item height, key identity, scroll restoration and focus behavior.

Current semantic events like List `onEndReached`/`onRefresh` are declared in contracts but are not automatically synthesized by the generic DOM event adapter. Do not document or rely on them as automatic infinite-scroll/pull-to-refresh engines without a component/runtime layer that dispatches those events.
