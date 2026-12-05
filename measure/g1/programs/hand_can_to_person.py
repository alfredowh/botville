# serveDrink: hand a held can to the resident on the sofa: upright into their open palm, then let go.
# Re-entrant: run again from the top (after a person handed control back), it skips what is done.
palm = task["palm"]                                   # top centre of the resident's open palm
if holding():
    carry_to(offset(palm, dz=0.08))                   # above the palm
    carry_to(offset(palm, dz=0.004), slow=True)       # down into it
    hold(0.4)                                         # let it settle in the palm
    open_hand()
move(offset(pad(), dz=0.08))                          # open hand straight up
move(task["carry"])
result = not holding()
