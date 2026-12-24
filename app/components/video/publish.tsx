import type { Script } from "../../../server/types.ts";
import { CopyButton } from "./parts";

export function Publish({ publish }: { publish: Script["publish"] }) {
  const tags = publish.tags.join(", ");
  return (
    <section className="publish">
      <h2>For the upload</h2>
      <h3>Titles to choose from</h3>
      <ul>{publish.titles.map((title, i) => <li key={i}><span>{title}</span><CopyButton text={title} label={`Title ${i + 1}`} /></li>)}</ul>
      <div className="head"><h3>Description</h3><CopyButton text={publish.description} label="Description" /></div>
      <p className="long">{publish.description}</p>
      <div className="head"><h3>Tags</h3><CopyButton text={tags} label="Tags" /></div>
      <p>{tags}</p>
    </section>
  );
}
