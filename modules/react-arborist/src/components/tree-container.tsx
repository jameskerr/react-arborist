import { useDataUpdates, useTreeApi } from "../context.js";

export function TreeContainer() {
  /* Re-render on data and open-state changes so a custom container that reads
     tree.visibleNodes stays current without subscribing on its own. */
  useDataUpdates();
  const tree = useTreeApi();
  const Container = tree.renderContainer;
  return <Container tree={tree} />;
}
