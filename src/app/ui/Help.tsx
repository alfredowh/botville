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
          Design a home, deploy a robot fleet into it, and supervise the robots at the level of{" "}
          <i>jobs</i>, not motor control. Each robot type has real limits: reach, payload, number of
          arms, speed, how much slower than a person it works, and a battery it charges at its dock.
        </p>
        <ol className="steps">
          <li>
            <b>Watch.</b> With autonomy on, robots pick household jobs themselves: dishes after
            meals, thirsty plants, drink requests, full bins.
          </li>
          <li>
            <b>Command.</b> Pick a robot at the bottom (or press <kbd>Tab</kbd>), click furniture or
            floor, and choose from the ring of actions. It interrupts what the robot was doing;{" "}
            <kbd>Shift</kbd>+click queues it instead. Greyed-out actions tell you why that robot
            can't.
          </li>
          <li>
            <b>Build.</b> Switch to <kbd>B</kbd>uild to move furniture, add or remove robots, and
            import or export your home.
          </li>
          <li>
            <b>Plan.</b> The <b>Fleet planner</b> simulates whole days for different fleets on your
            layout and recommends the cheapest one that keeps the home tidy and serves drinks on
            time.
          </li>
        </ol>
        <p className="small muted">
          Controls are at the bottom: robots on the left, what the selected robot is doing in the
          middle, time and Live/Build on the right. Any ⓘ button explains more.
        </p>
        <p className="small muted">
          Keys: <kbd>Space</kbd> pause · <kbd>1</kbd>–<kbd>5</kbd> speed · <kbd>Tab</kbd> next robot
          (click its portrait again to zoom to it) · <kbd>B</kbd> build · <kbd>R</kbd> rotate ·{" "}
          <kbd>Esc</kbd> close. Drag to pan, scroll to zoom, right-drag to rotate.
        </p>
        <button type="button" className="btn primary" onClick={() => store.dismissHelp()}>
          Start
        </button>
      </div>
    </div>
  );
}
