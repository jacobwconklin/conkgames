"""Browser lab execution harness. Also exercised by the Node/Pyodide tests."""
import ast
import contextlib
import io
import json
import sys
import time
import traceback


class _ReachedGoal(BaseException):
    pass


class _RunLimit(BaseException):
    pass


def execute_request(request_json):
    request = json.loads(request_json)
    maze = request['maze']
    state = dict(request['state'])
    events = []
    output = io.StringIO()
    started = time.monotonic()
    line_count = 0
    current_line = None
    current_file = None
    error = None
    directions = [(0, -1), (1, 0), (0, 1), (-1, 0)]

    def at_goal():
        return state['x'] == maze['goal']['x'] and state['y'] == maze['goal']['y']

    def is_wall(direction):
        offsets = {'ahead': 0, 'left': -1, 'right': 1, 'behind': 2}
        if not isinstance(direction, str) or direction not in offsets:
            raise ValueError('Direction must be "ahead", "left", "right", or "behind" (in quotes).')
        facing = (state['direction'] + offsets[direction]) % 4
        return bool(maze['cells'][state['y'] * maze['width'] + state['x']] & (1 << facing))

    def is_clear(direction):
        return not is_wall(direction)

    def action(name):
        if len(events) >= 5000:
            raise _RunLimit('Action limit reached after 5,000 actions. Your robot may be repeating a route; check decisions at junctions.')
        blocked = name == 'move_forward' and is_wall('ahead')
        if name == 'move_forward' and not blocked:
            dx, dy = directions[state['direction']]
            state['x'] += dx
            state['y'] += dy
        elif name == 'turn_left':
            state['direction'] = (state['direction'] - 1) % 4
        elif name == 'turn_right':
            state['direction'] = (state['direction'] + 1) % 4
        events.append({**state, 'action': name, 'blocked': blocked, 'line': current_line, 'file': current_file})
        if at_goal():
            raise _ReachedGoal()

    def trace(frame, event, arg):
        nonlocal line_count, current_line, current_file
        if frame.f_code.co_filename in ('functions.py', 'command.py') and event == 'line':
            current_line = frame.f_lineno
            current_file = frame.f_code.co_filename
            line_count += 1
            if line_count > 100000 or time.monotonic() - started > 2:
                raise _RunLimit('Loop stopped after too many steps. Does its condition ever become False?')
        return trace

    # A fresh namespace avoids old/renamed helpers and stale maze variables.
    namespace = {
        'move_forward': lambda: action('move_forward'),
        'turn_left': lambda: action('turn_left'),
        'turn_right': lambda: action('turn_right'),
        'is_wall': is_wall, 'is_clear': is_clear, 'at_goal': at_goal,
        'maze_width': maze['width'], 'maze_height': maze['height'],
        '__name__': '__student__',
    }
    class LimitedOutput:
        def write(self, value):
            if output.tell() + len(value) > 8000:
                raise _RunLimit('Output limit reached. Check your print loop.')
            return output.write(value)

        def flush(self):
            pass

    try:
        tree = ast.parse(request['definitions'], filename='functions.py')
        for node in tree.body:
            if not isinstance(node, ast.FunctionDef):
                raise SyntaxError('Put function definitions here. Type calls in the command box.', ('functions.py', node.lineno, 1, request['definitions'].splitlines()[node.lineno - 1]))
        sys.settrace(trace)
        with contextlib.redirect_stdout(LimitedOutput()):
            exec(compile(tree, 'functions.py', 'exec'), namespace)
            # Show sensor values, just like a small Python console.
            try:
                command = compile(request['command'], 'command.py', 'eval')
            except SyntaxError:
                exec(compile(request['command'], 'command.py', 'exec'), namespace)
            else:
                result = eval(command, namespace)
                if result is not None:
                    print(repr(result))
    except _ReachedGoal:
        pass
    except BaseException as exc:
        sys.settrace(None)
        frames = traceback.extract_tb(exc.__traceback__)
        frame = next((f for f in reversed(frames) if f.filename in ('functions.py', 'command.py')), None)
        error = {
            'kind': 'limit' if isinstance(exc, _RunLimit) else 'python',
            'message': str(exc) if isinstance(exc, _RunLimit) else f'{type(exc).__name__}: {exc}',
            'line': getattr(exc, 'lineno', None) or (frame.lineno if frame else None),
            'file': getattr(exc, 'filename', None) or (frame.filename if frame else None),
        }
    finally:
        sys.settrace(None)
    return json.dumps({'events': events, 'state': state, 'output': output.getvalue(), 'error': error, 'solved': at_goal()})
