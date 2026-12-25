import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "react-email";

export type NotificationProps = {
  heading: string;
  lines: string[];
  actionUrl: string;
  actionLabel: string;
  organizationName: string;
};

export function NotificationEmail(props: NotificationProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{props.heading}</Preview>
      <Body style={{ backgroundColor: "#f4f4f5", fontFamily: "Helvetica, Arial, sans-serif" }}>
        <Container style={{ backgroundColor: "#ffffff", padding: 24, borderRadius: 8 }}>
          <Heading as="h1" style={{ fontSize: 20 }}>
            {props.heading}
          </Heading>
          {props.lines.map((line) => (
            <Text key={line} style={{ fontSize: 14, color: "#27272a" }}>
              {line}
            </Text>
          ))}
          <Button
            href={props.actionUrl}
            style={{ backgroundColor: "#18181b", color: "#ffffff", padding: "10px 16px" }}
          >
            {props.actionLabel}
          </Button>
          <Text style={{ fontSize: 12, color: "#71717a" }}>
            Sent by Keyline for {props.organizationName}.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
