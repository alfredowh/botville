# pickBoard: pick up a cutting board lying flat on the counter. Fingers cannot get under it, so:
# press down on it with the closed hand and pull it toward the body until its near edge overhangs
# the counter (the hand slips a little: look again and pull again, at most three times), then
# pinch the overhang (thumb under, fingers on top) and lift it.
# Re-entrant: run again from the top (after a person handed control back), it skips what is done.
depth, width, thick = task["board"]
goal = task["edge_x"] - task["overhang"]            # where the near edge should end up
if not holding():
    board = look()
    slide = board["xyz"][0] - depth / 2 - goal      # how far it still has to come
    if slide > 0.015:
        move(task["ready"], top_pinch())
        close_hand()                                # a closed hand presses with its fingers
    if slide > 0.015:                               # pull, first time
        b = board["xyz"]
        move([b[0] - 0.04, b[1], b[2] + thick + 0.06])           # above the board, in front of its middle
        move([b[0] - 0.04, b[1], b[2] + thick - 0.012], slow=True)   # press down on it
        move(offset(pad(), dx=-slide), via=2, slow=True)        # pull it toward the body
        move(offset(pad(), dz=0.06))                # lift the hand off
        board = look()
        slide = board["xyz"][0] - depth / 2 - goal
    if slide > 0.015:                               # again, by what is missing
        b = board["xyz"]
        move([b[0] - 0.04, b[1], b[2] + thick + 0.06])
        move([b[0] - 0.04, b[1], b[2] + thick - 0.012], slow=True)
        move(offset(pad(), dx=-slide), via=2, slow=True)
        move(offset(pad(), dz=0.06))
        board = look()
        slide = board["xyz"][0] - depth / 2 - goal
    if slide > 0.015:                               # and a third time
        b = board["xyz"]
        move([b[0] - 0.04, b[1], b[2] + thick + 0.06])
        move([b[0] - 0.04, b[1], b[2] + thick - 0.012], slow=True)
        move(offset(pad(), dx=-slide), via=2, slow=True)
        move(offset(pad(), dz=0.06))
        board = look()
    grip, R = edge_grip(board)                      # thumb under the overhang, fingers on top
    move([task["edge_x"] - 0.08, grip[1], grip[2] + 0.10], via=2)  # back out, clear of the board
    open_hand()
    move([task["edge_x"] - 0.08, grip[1], grip[2] + 0.10], R)      # turn the hand for the pinch
    move(offset(grip, dx=-0.07), R, slow=True)      # down, level with the board, in front of it
    board = look(wrist=True)                        # closer look with the wrist camera
    grip, R = edge_grip(board)
    move(grip, R, slow=True)                        # in around the edge
    hold(0.3)
    close_hand()
    move(offset(grip, dz=0.06), slow=True)          # lift it off the counter
    move(offset(grip, dx=-0.06, dz=0.10))           # and back, clear of the counter
else:
    move(offset(pad(), dz=0.05))
move(task["carry"], via=2)
result = holding()
