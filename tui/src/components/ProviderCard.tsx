import { colors } from "../constants/tui"
import type { ProviderCardViewProps } from "../types/tui"
import { SettingsCard } from "./SettingsCard"

export function ProviderCard(props: ProviderCardViewProps) {
  return (
    <SettingsCard
      {...props}
      selected={false}
      statusColor={props.enabled ? colors.accent : colors.muted}
    />
  )
}
