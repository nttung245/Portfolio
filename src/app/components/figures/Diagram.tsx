import tall from "../../../assets/hiagi-tall.svg";
import wide from "../../../assets/hiagi-wide.svg";

// Both drawings are exported from docs/diagrams/*.excalidraw.
export function Diagram() {
  return (
    <figure className="figure diagram">
      <picture>
        <source media="(max-width: 740px)" srcSet={tall} width="412" height="1242" />
        <img
          src={wide} width="1117" height="700" loading="lazy" decoding="async"
          alt="How HiAGI works. Gemini turns a REST API description into an OpenAPI spec. swagger-cli validates it, and if it fails, the error joins the next try, up to five. A valid spec goes to a RabbitMQ build queue, then to a Docker container of its own, where Gemini writes the TypeScript server. The server starts, passes a health check and is recorded in MongoDB with its status and port. When Claude connects, a proxy checks the token, asks MongoDB whether the server is running and routes the request to its container."
        />
      </picture>
      <figcaption>From an API description to a tool that Claude can call. A model does the shaded steps, and plain code does the rest.</figcaption>
    </figure>
  );
}
