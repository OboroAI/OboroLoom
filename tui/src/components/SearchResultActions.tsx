import { Show } from "solid-js"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"

export function SearchResultActions({ state }: StateProps) {
  const { t, actions } = state
  const size = state.layout.search

  return (
    <>
      <Show when={state.canSearchByTrack()}>
        <Button
          label={t("Similar")}
          paddingX={size.actionPadding()}
          action={() => actions.similar()}
          fill={size.sidebar()}
          hoverable
        />
        <Button
          label={t("Fragment")}
          paddingX={size.actionPadding()}
          action={() => actions.similar(true)}
          fill={size.sidebar()}
          hoverable
        />
      </Show>
      <Show when={state.canLikeTrack()}>
        <Button
          label={t("Like")}
          paddingX={size.sidebar() ? 0 : 1}
          action={() => actions.rate("like")}
          fill={size.sidebar()}
          hoverable
        />
        <Show when={size.sidebar()}>
          <Button
            label={t("Dislike")}
            action={() => actions.rate("dislike")}
            paddingX={0}
            fill
            hoverable
          />
          <Button
            label={t("Known")}
            action={() => actions.rate("known")}
            paddingX={0}
            fill
            hoverable
          />
        </Show>
      </Show>
    </>
  )
}
