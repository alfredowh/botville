import { store } from "../store";

export function Help() {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop click closes the dialog; the button also works
    <div
      className="modal-bg"
      onClick={() => store.dismissHelp()}
      onKeyDown={(e) => e.key === "Escape" && store.dismissHelp()}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: stops backdrop clicks */}
      <div className="modal panel" onClick={(e) => e.stopPropagation()} onKeyDown={() => {}}>
        <h2>Welcome to Botville</h2>
        <p>
          Design a home, put Unitree G1 humanoids into it, and supervise them at the level of{" "}
          <i>jobs</i>, not motor control. The G1 has real limits: reach, payload, speed, how much
          slower than a person it works, and a battery it charges at its dock. Eleven of its
          household skills are measured in physics; robot-friendly furniture brings more chores
          within its reach.
        </p>
        <ol className="steps">
          <li>
            <b>Watch.</b> Miko and Mika live here: they cook, eat, ask for drinks, bathe, go to
            work, sleep. The orb above each head is their mood, and the home's mood (top right) is
            your score; their faces at the bottom open their needs. With autonomy on, the G1 picks
            up what they leave behind: dishes, the knife, board and pot, drinks, towels, groceries,
            plants, the trash. The faceted orb above the G1's head glows green when all is well,
            amber while it waits or runs low, red when it needs you.
          </li>
          <li>
            <b>Command.</b> Pick a G1 at the bottom (or press <kbd>Tab</kbd>), click furniture or
            floor, and choose from the ring of actions. It interrupts what the G1 was doing;{" "}
            <kbd>Shift</kbd>+click queues it instead. Greyed-out actions tell you why it can't. Or
            press <b>Drive</b> above the panel: walk it yourself, or let it stand and steer and turn
            one hand in 3D (Hands), each hand gripping on its own; keys, gamepad or touch joysticks.
          </li>
          <li>
            <b>Furnish.</b> Click a cabinet, fridge or trash bin and switch it to its robot-friendly
            variant in the ⓘ popup (lower shelves, a lighter bag).
          </li>
          <li>
            <b>Build.</b> Switch to <kbd>B</kbd>uild to move furniture, draw walls, add or remove
            G1s, and import, export or share your home.
          </li>
        </ol>
        <p className="small muted">
          Controls are at the bottom: G1s on the left, what the selected one is doing in the middle,
          time and Live/Build on the right. Any ⓘ button explains more.
        </p>
        <p className="small muted">
          Keys: <kbd>Space</kbd> pause · <kbd>1</kbd>–<kbd>5</kbd> speed · <kbd>Tab</kbd> next robot
          (click its portrait again to zoom to it) · <kbd>C</kbd> camera (home, follow, robot's
          eyes) · <kbd>B</kbd> build · <kbd>R</kbd> rotate · <kbd>M</kbd> mute · <kbd>Esc</kbd>{" "}
          close. Drag to pan, scroll to zoom, right-drag to rotate.
        </p>
        <div className="help-foot">
          <button type="button" className="btn primary" onClick={() => store.dismissHelp()}>
            Start
          </button>
        </div>
      </div>
    </div>
  );
}
