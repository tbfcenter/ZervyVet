export interface FlexCardParams {
  badge: string;
  badgeColor?: string;
  title: string;
  subtitle: string;
  rows: Array<{ label: string; value: string }>;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}

/**
 * สร้างโครงสร้าง LINE Flex Message แบบมินิมอล-มืออาชีพ (โทนสี Zervy Vet #042130 / #0D9488)
 */
export function buildClinicFlexBubble(params: FlexCardParams): Record<string, unknown> {
  const bodyContents: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: params.badge,
      weight: "bold",
      size: "xs",
      color: params.badgeColor || "#0D9488",
    },
    {
      type: "text",
      text: params.title,
      weight: "bold",
      size: "lg",
      color: "#042130",
      wrap: true,
      margin: "xs",
    },
    {
      type: "text",
      text: params.subtitle,
      size: "xs",
      color: "#535862",
      wrap: true,
      margin: "xs",
    },
    {
      type: "separator",
      margin: "md",
      color: "#E5E5E5",
    },
    {
      type: "box",
      layout: "vertical",
      margin: "md",
      spacing: "sm",
      contents: params.rows.map((r) => ({
        type: "box",
        layout: "baseline",
        spacing: "sm",
        contents: [
          {
            type: "text",
            text: r.label,
            color: "#666666",
            size: "xs",
            flex: 3,
          },
          {
            type: "text",
            text: r.value,
            color: "#042130",
            size: "xs",
            weight: "bold",
            flex: 5,
            wrap: true,
          },
        ],
      })),
    },
  ];

  if (params.footerNote) {
    bodyContents.push({
      type: "text",
      text: params.footerNote,
      size: "xxs",
      color: "#94A3B8",
      wrap: true,
      margin: "md",
    });
  }

  const bubble: Record<string, unknown> = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      contents: bodyContents,
    },
  };

  if (params.ctaLabel && params.ctaUrl) {
    bubble.footer = {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        {
          type: "button",
          style: "primary",
          color: "#0F766E",
          height: "sm",
          action: {
            type: "uri",
            label: params.ctaLabel,
            uri: params.ctaUrl,
          },
        },
      ],
    };
  }

  return bubble;
}
