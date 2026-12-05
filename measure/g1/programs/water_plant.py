# waterPlant: water a potted plant: the can's spout over the soil, tip it forward until most of the
# water has run out, then upright again.
# Re-entrant: run again from the top (after a person handed control back), it pours what is left.
pot = task["pot"]                                       # centre of the pot's rim
if water() > task["keep_l"]:
    tip = spout()                                       # where the spout tip is now
    # the hand where the upright spout tip is 20 cm above the rim, 9 cm past the pot's centre:
    # tipping the can swings the tip back over the soil
    over = offset(pad(), dx=pot[0] + 0.09 - tip[0], dy=pot[1] - tip[1], dz=pot[2] + 0.20 - tip[2])
    move(offset(over, dx=-0.10), via=2)                 # just short of the pot
    move(over)                                          # spout over the soil
    move(over, top_pinch(tilt_deg=35), slow=True)       # tip it forward: the water starts to run
    hold(2)
    move(over, top_pinch(tilt_deg=55), slow=True)       # further, as the can empties
    hold(task["pour_s"])
    move(over, top_pinch(), slow=True)                  # upright again
move(task["carry"], via=2)
result = water()
