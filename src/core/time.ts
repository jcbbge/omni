// =============================================================================
// Shared time-range parsing (used by both library API and CLI)
// =============================================================================

/**
 * Parse a time range string into an ISO timestamp.
 * Supports: Nm (minutes), Nh (hours), Nd (days), or ISO 8601 timestamp.
 * Returns the computed start timestamp as ISO string.
 */
export function parseSince(since: string): string {
  // Try relative time: 5m, 1h, 2d
  const match = since.match(/^(\d+)([mhd])$/);
  if (match) {
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const now = Date.now();
    let ms: number;
    switch (unit) {
      case "m":
        ms = value * 60 * 1000;
        break;
      case "h":
        ms = value * 60 * 60 * 1000;
        break;
      case "d":
        ms = value * 24 * 60 * 60 * 1000;
        break;
      default:
        throw new Error(`Unknown time unit: ${unit}`);
    }
    return new Date(now - ms).toISOString();
  }

  // Try ISO timestamp
  const date = new Date(since);
  if (!isNaN(date.getTime())) {
    return date.toISOString();
  }

  throw new Error(
    `Invalid time range: "${since}". Use Nm (minutes), Nh (hours), Nd (days), or ISO timestamp.`
  );
}

