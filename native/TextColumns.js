(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITTextColumns = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function columnOf(row, columns) {
    for (var index = 0; index < columns.length; index++) {
      var column = columns[index];
      var overlap = Math.min(row.rect.x + row.rect.width, column.maxX) -
        Math.max(row.rect.x, column.minX);
      if (overlap > 0.5 * Math.min(row.rect.width, column.maxX - column.minX)) {
        return column;
      }
    }
    return null;
  }

  // 依据行的横向位置划分阅读栏：跨栏的宽行单独成栏。
  function split(rows, media) {
    var width = media ? media.width : 0;
    var wide = [];
    var narrow = [];
    rows.forEach(function (row) {
      var center = row.rect.x + row.rect.width / 2;
      var pageCenter = media ? media.x + width / 2 : center;
      var centered = width && Math.abs(center - pageCenter) < width * 0.12;
      if (width && (row.rect.width > width * 0.7 || (row.rect.width > width * 0.42 && centered))) {
        wide.push(row);
      } else {
        narrow.push(row);
      }
    });
    var columns = [];
    narrow.forEach(function (row) {
      var column = columnOf(row, columns);
      if (column) {
        column.rows.push(row);
        column.minX = Math.min(column.minX, row.rect.x);
        column.maxX = Math.max(column.maxX, row.rect.x + row.rect.width);
        return;
      }
      columns.push({
        rows: [row],
        minX: row.rect.x,
        maxX: row.rect.x + row.rect.width,
      });
    });
    var usable = columns.filter(function (column) { return column.rows.length >= 3; });
    if (usable.length < 2) {
      var all = columns.reduce(function (acc, column) {
        return acc.concat(column.rows);
      }, []).concat(wide);
      columns = all.length
        ? [{
          rows: all,
          minX: Math.min.apply(null, all.map(function (row) { return row.rect.x; })),
          maxX: Math.max.apply(null, all.map(function (row) { return row.rect.x + row.rect.width; })),
        }]
        : [];
      wide = [];
    }
    if (wide.length) {
      columns.push({
        rows: wide,
        minX: Math.min.apply(null, wide.map(function (row) { return row.rect.x; })),
        maxX: Math.max.apply(null, wide.map(function (row) { return row.rect.x + row.rect.width; })),
        fullWidth: true,
      });
    }
    return columns.filter(function (column) { return column.rows.length > 0; });
  }

  return { split: split, columnOf: columnOf };
});
