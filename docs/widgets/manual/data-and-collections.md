# Data and collection widgets

DataTable, List and VirtualList are the data category.

Keep collection identity stable. Large collections should be paginated or virtualized where appropriate; avoid reconstructing expensive derived collections on every update.

`VirtualList` represents a contract for bounded rendering work, but application behavior still depends on the actual data/rendering integration in use. Verify item height, key identity, scroll restoration and focus behavior.

List `onEndReached` fires when scrolling brings the end of the list near, once on each arrival, whether the list scrolls by itself, inside a `ScrollView` or with the page; `onEndReachedThreshold` sets how near, as a share of the visible length. Loading the next items is the application's work: add them to `items` in the handler. List has no pull-to-refresh.
