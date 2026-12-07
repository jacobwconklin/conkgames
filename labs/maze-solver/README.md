# Maze Solver lab

Selected as the next monthly lab after Custom Character. This lab focuses on programming: reusable functions, `if` statements, and `while` loops. The first implementation uses real Python in the browser and builds to static files for S3.

The page contains three activities in order: **Maze Solver, Free Play, Snake**. The maze retains its lesson cards. Free Play and Snake each have only a playground and toolkit, with collapsible command help inside the toolkit.

## Run and build

- `npm install` installs the pinned editor, Python runtime, and build dependencies.
- `npm run dev` builds both labs, watches their source, and starts Astro. Open `/labs/maze-solver.html`.
- `npm run build:maze` generates the Maze Solver HTML and runtime files under `public/labs/`.
- `npm run build` builds both labs and the Astro site into `dist/`.
- `npm run preview` serves that static production build locally.
- `npm run test:maze` tests actual Python execution, loop limits, error recovery, and generated mazes.

Deploy the whole `dist/` directory using the existing S3 workflow. The entry file is `dist/labs/maze-solver.html`; its companion `dist/labs/maze-solver/` folder contains the worker and locally served Pyodide assets. This is a static build, not a single self-contained HTML file: Python needs its WebAssembly binary and standard-library ZIP. No Python server, external CDN, or special cross-origin isolation headers are required. Serve over HTTP/HTTPS, not `file://`.

`deploy.mjs` sets JavaScript MIME types for `.mjs`, `application/wasm` for `.wasm`, and `application/zip` for `.zip`. Generated lab files are ignored by Git and recreated at build time. The core Python assets total approximately 13.5 MB before HTTP compression; first-load performance on school devices remains worth checking.

## Source map

- `template.html`, `style.css`: workspace, lesson cards, and visual design.
- `app.mjs`: CodeMirror editor, command input, drawing, playback, saving, and worker lifecycle.
- `maze.mjs`: seeded perfect-maze generation and the practice corridor.
- `runtime.py`: movement/sensor API, Python execution, traces, errors, and loop limits.
- `worker.mjs`: loads the local Python runtime and handles execution requests.
- `../../scripts/build-maze.mjs`: bundles the interface into HTML, bundles the worker, and copies core Pyodide files.
- `../../tests/maze-solver.test.mjs`: runtime and maze tests, including a teacher-only reference solver.
- `activities.mjs`, `activity-ui.mjs`: Free Play and Snake interfaces, saved notebooks, independent worker controls, and live action timing.
- `activity-runtime.py`: cooperative Python execution for both new activities. Student calls are internally awaited so actions can animate and sensors can read current world state, while students use ordinary `def`, `if`, and `while` syntax.
- `free-play.mjs`, `snake.mjs`: testable stage commands, robot collision rules, and Snake simulation.
- `../../tests/activities.test.mjs`: live sensing, drawing, composed Python helpers, recovery, and Snake behavior tests.

## Free Play

Two robots, A and B, share one function notebook but have separate command inputs and Run/Stop controls. Either can call any notebook function. Both can run simultaneously; stopping one preserves the other robot's run. Starter helpers `square()`, `greet()`, and `my_show()` demonstrate drawing, decisions, and functions calling other functions. Each robot starts with its pen up.

| Command | Behavior |
| --- | --- |
| `move_forward()`, `turn_left()`, `turn_right()` | Move one cell or turn 90 degrees. Stage edges and the other robot block movement. |
| `is_robot(direction)` | Check whether the adjacent cell in that relative direction contains the other robot. |
| `is_wall(direction)`, `is_clear(direction)` | Check the stage edge, or whether a step is free of both edge and robot. |
| `set_color("purple")` | Change this robot's color and the color of subsequent pen strokes. CSS color names and hex colors are accepted. |
| `say("Hello!")` | Show a speech bubble of up to 80 characters. `say("")` clears it. |
| `pen_down()`, `pen_up()` | Start or stop drawing lines during movement. |
| `wait(0.5)` | Pause this robot for 0.01–5 seconds. |

Directions are `"ahead"`, `"left"`, `"right"`, and `"behind"`, relative to the robot running the code. Sensor checks read the live stage, including the other robot's latest position. Actions happen one at a time with the adjustable 0.01–1 second step delay. Reset Stage stops both robots and clears the drawing; Clear Drawing leaves the robots and code alone. The shared notebook is locked while either robot is running. Notebooks save locally and can be downloaded.

## Snake

The game calls `snake_control()` once per step, then automatically moves the snake forward. Students can choose `turn_left()`, `turn_right()`, or no turn. At most one turn is allowed per step, so students cannot reverse straight into themselves by issuing two turns. They do not need a forever loop or `move_forward()`. The starter controller calls a `danger_ahead()` helper and avoids immediate collisions where possible; it is intentionally not a complete food-finding strategy.

Sensors use the same four relative direction strings. `is_wall()` checks the board edge, `is_body()` checks for a body collision on the next step, and `is_clear()` checks both. The tail cell counts as clear when the tail will move away that step. `is_food()` checks whether food is anywhere along a straight line in that direction, even if the body is between the head and food.

Eating food increases the score and length. A wall or body collision ends the game; filling the board wins. Stop pauses, allowing edits before continuing. Reset starts a new game and preserves the notebook. Each tick reloads the current function definitions; ordinary local variables are local to that call. Helpers, parameters, return values, and conditionals work normally.

## New activity execution and recovery

Free Play uses a separate lazily loaded Python worker for each robot; Snake has its own worker. Workers share the static cached runtime assets, but each actor has independent execution and cancellation. Student function calls are transformed internally into cooperative awaits; the page performs an action, waits for the selected delay, and then lets Python continue. Function definitions, loops, local variables, and return values retain their usual meaning. This teaching runtime is designed for plain functions; decorators and generator-based programming are outside the lesson.

Loops have a 100,000-checkpoint limit, action runs have a 5,000-action limit, and printed output is capped at 8,000 characters. The independent 5-second computation watchdog is paused while a normal action delay is pending. Stop terminates that actor's worker and cancels any pending reply. Completed actions stay visible; cancelled runs cannot apply later actions. Snake commits its turn only after a successful controller call. These are classroom recovery tools, not a security sandbox for hostile Python code.

## Main idea

Students guide a character through a grid maze by typing function calls. Moving one square at a time should make repetition noticeable, giving students a reason to create named functions that group actions together. Their custom functions can call built-in commands and other custom functions, gradually building toward a single `solve()` call.

The goal is to develop a reusable strategy that works on unfamiliar mazes, rather than memorize a sequence of turns for one maze.

## Recommended framework and tools

Use the existing **Astro site with a JavaScript interface, CodeMirror for editing, and Pyodide running Python in a Web Worker**. Render the maze with a simple HTML grid or canvas; a full game engine is unnecessary for discrete movement and turns.

- **Astro and JavaScript:** Keep this lab within the existing site's build and hosting setup. JavaScript handles the interface and maze animation.
- **CodeMirror:** Use a Python editor with syntax highlighting, line numbers, and indentation support. Students still type their calls and definitions; keep automatic code completion off initially. See [CodeMirror's Python support](https://code.haverbeke.berlin/codemirror/lang-python).
- **Pyodide:** Run real Python in the browser, so `def`, `if`, `while`, and functions calling other functions have normal Python behavior. Students need no local Python installation or Python backend. Pyodide is CPython compiled to WebAssembly; see the [official overview](https://pyodide.org/en/stable/).
- **Web Worker:** Run student code separately from the interface so a long-running program does not freeze the page. See [Pyodide's worker documentation](https://pyodide.org/en/stable/usage/webworker.html).

The first implementation uses this stack. The main tradeoff is downloading and initializing a Python runtime; measure first-load performance on school devices and networks. The runtime version is pinned in `package.json`, and the build copies only the core runtime files.

### Alternatives considered

| Option | Fit for this lab |
| --- | --- |
| Streamlit | Useful for Python-driven apps, but its normal architecture requires a Python server. A custom browser interface is a better fit for animated movement and a typed command workspace on this existing site. See [Streamlit architecture](https://docs.streamlit.io/develop/concepts/architecture/architecture). |
| Skulpt | Built for Python execution in the browser and worth considering if Pyodide startup proves unsuitable. Its Python compatibility differs from CPython, so verify the required language behavior before choosing it. See [Skulpt](https://skulpt.org/). |
| JavaScript student code | A viable browser-native option if teaching JavaScript becomes the priority. Python is the recommendation here for its readable function, condition, and loop syntax. |
| Custom Python-like interpreter | Would require defining and maintaining our own language behavior and error messages. Real Python gives students transferable syntax and predictable function composition. |

## Student experience

Show the maze, a persistent function editor, a command input, and an output/error area together. A short reference lists the available commands. Students type calls such as `move_forward()` and submit them to see the result; movement buttons and arrow-key steering should not bypass that exercise.

Keep function definitions available across command submissions. Students should be able to define a helper once, call it repeatedly, and use it inside another function. The editor should support ordinary top-level definitions; calling a helper from another function does not require teaching nested definitions or recursion.

Provide Run, Stop, Reset Position, and New Maze controls. Resetting the character or generating another maze preserves the student's code. A Step delay slider sets the pause between every move or turn from 0.01 to 1 second in 0.01-second increments, including 0.1s and 0.5s. It remains adjustable during playback; every action is shown individually, even at the minimum delay. Students do not need to write sleep calls. Show useful error locations and save code locally so experimentation does not erase their work.

The notebook holds function definitions; the command box executes calls or short Python statements. Definitions are reloaded into a fresh namespace on each submission, so edits take effect immediately and renamed helpers cannot linger. Functions persist as notebook text; command-created variables do not persist between submissions. The notebook is locked during a run so highlighted source lines match the executing code.

### Proposed built-in vocabulary

| Name | Behavior |
| --- | --- |
| `move_forward()` | Move one cell in the facing direction. A wall blocks movement and produces visible feedback. |
| `turn_left()` | Turn 90 degrees left without moving. |
| `turn_right()` | Turn 90 degrees right without moving. |
| `is_wall(direction)` | Return `True` if a wall blocks the adjacent cell in that relative direction. |
| `is_clear(direction)` | Return `True` if the adjacent cell in that relative direction is open. |
| `at_goal()` | Return `True` when the character reaches the exit. |
| `maze_width`, `maze_height` | Dimensions in cells, supplied fresh on each submission. |

Pass a quoted direction: `"ahead"`, `"left"`, `"right"`, or `"behind"`. Directions are relative to the robot's current facing, not fixed compass directions. For example, `is_clear("right")` checks the passage to the robot's right without turning or moving it. Invalid direction values produce an error listing the accepted choices.

## Teaching progression

1. **Type individual commands.** Start in a corridor and manually type repeated moves and turns. Let the repetition establish the problem that functions will solve.
2. **Group actions into a function.** Introduce `def`, indentation, and calling a function by name. A small helper such as turning around makes reuse immediately visible.
3. **Build `walk_until_wall()` together.** Lead students through a `while` loop: keep moving while the path ahead is clear.
4. **Create and combine helpers independently.** Students invent functions, test them, and call them from other functions. Encourage small behaviors they can explain and reuse.
5. **Develop `solve()`.** Students combine decisions, repetition, and helpers into a strategy that reaches the exit with one call.
6. **Test generalization.** Reset and run the same code on new maze layouts and sizes. Discuss why a strategy succeeds or fails, then revise it.

### Guided example: `walk_until_wall()`

```python
def walk_until_wall():
    while is_clear("ahead"):
        move_forward()
```

Then students type `walk_until_wall()` to use it. Python checks `is_clear("ahead")` before each move and stops repeating when it returns `False`. This directly expresses the intended behavior without counting steps. Explain that `if` makes a decision once, while `while` keeps testing a condition and repeating. Reaching the goal also ends the current run automatically.

The guided example teaches a building block, not the finished solver. Walking to a wall can skip side passages, so students must decide when that helper is useful and when their strategy needs to inspect a junction one cell at a time. Keep the completed `solve()` algorithm out of the initial student instructions.

## What "any maze" means

For the first version, generate connected **perfect mazes**: every cell is reachable and there is exactly one path between any two cells, with no loops. Put the entrance and exit on the outer boundary. The target is a solver that works on any maze generated under these rules, using the same functions without editing the route for each layout.

These constraints make consistent left- or right-wall following a viable eventual strategy. Wall following does not solve every arbitrary maze: loops and disconnected wall structures can trap it in repeated routes. Supporting general mazes would be a later lesson involving memory, visited cells, and backtracking.

For the solver challenge, introduce `while not at_goal():` and ask students what actions should happen inside it. Every loop needs a way to change the state so its condition can eventually become false. Runtime limits are recovery tools, not successful completion. Passing a batch of random mazes is useful evidence, but students should also explain why their rule works for the supported maze structure.

## Execution, action speed, and runaway loops

Python calculates an ordered action trace inside the worker. Moves update the simulation immediately, so later sensor checks see the correct state. The page then animates that trace, pausing for the selected delay after each move or turn. This is playback timing, not a Python `sleep()`, and is separate from execution time limits. Source-line highlights follow the actions; this is not a full statement-by-statement debugger.

Three limits help recover from mistakes:

- Python tracing stops a submission after 100,000 student line events or 2 seconds checked at those events. This catches `while True: pass`, including loops with no movement commands.
- A submission can record at most 5,000 actions and 8,000 characters of printed output.
- An independent page timer terminates and reloads the worker after 5 seconds of execution if Python has not returned. Stop can also terminate an executing worker immediately. Slow playback is not counted against that timer.

These are classroom recovery limits, not a security sandbox for untrusted programs. Python runs on the student's device. Keep the runtime separate from privileged server execution.

When an execution, action, or output limit is hit, show the error immediately and preview at most the first 500 recorded actions, counting turns and blocked moves. Keep the warning visible during playback and retain the last displayed position when the preview ends or Stop is pressed. Ordinary Python errors retain and replay any preceding actions, then identify the failing source line.

Stop during playback cancels undisplayed actions and retains the last displayed position. Every new request receives that displayed state and the current notebook definitions, preventing hidden computed moves from leaking into the next run. Reset returns to the entrance, preserves code, and clears the movement trail. New Maze preserves code too. Runs cannot overlap.

The implementation uses worker termination rather than Pyodide's cooperative interrupt mechanism, which requires `SharedArrayBuffer` and additional hosting headers. See [Pyodide interrupt documentation](https://pyodide.org/en/stable/usage/keyboard-interrupts.html).

## Frogger

Frogger sits after Snake and before Free Play, with its own saved notebook. The fixed 11-by-8 crossing goes left to right, with safe banks between vertical road and water lanes. Every move or `wait()` advances all lanes one step; sensors do not advance time. Cars and lily pads wrap within their lanes, but a frog carried off the board loses. Reset restores the same crossing and preserves code.

Commands: `move_right()`, `move_left()`, `move_up()`, `move_down()`, and `wait()` with no arguments. Each hop lands after the lanes update. Waiting on a lily pad carries the frog with that pad. Stop cancels the running program and retains the displayed world.

Sensors take absolute directions `"right"`, `"left"`, `"up"`, `"down"`, or `"here"`. They predict the result of the next hop or, for `"here"`, the next wait including pad movement. `is_clear(direction)` checks bounds and cars, not water support; `is_lilypad(direction)` checks for a pad; `is_water(direction)` identifies a water lane. `at_goal()` reports arrival at the far bank. There is deliberately no built-in `is_safe()`: students compose the checks with Boolean operators, then check before each move and wait. The starter makes just one hop rather than providing the finished solution.
