extends Control
class_name GameUI

@onready var coin_label = $CoinLabel
@onready var health_label = $HealthLabel
@onready var timer_label = $TimerLabel
@onready var level_label = $LevelLabel
@onready var speed_label = $SpeedLabel
@onready var distance_label = $DistanceLabel

var player = null
var level_manager = null
var infinite_scroller = null
var game_time = 0.0
var level_name = "Infinite Runner"

func _ready():
	# Find player and level manager
	player = get_tree().get_first_node_in_group("player")
	level_manager = get_tree().get_first_node_in_group("level_manager")
	infinite_scroller = get_node_or_null("../InfiniteScroller")
	
	# Update labels
	update_coin_display()
	update_health_display()
	update_level_display()

func _process(delta):
	game_time += delta
	update_timer_display()
	update_speed_display()
	update_distance_display()

func update_coin_display():
	if coin_label and level_manager:
		coin_label.text = "Coins: " + str(level_manager.coins_collected) + "/" + str(level_manager.total_coins)

func update_health_display():
	if health_label and player:
		# Assuming player has a health property
		var health = player.get("health") if player.has_method("get_health") else "∞"
		health_label.text = "Health: " + str(health)

func update_timer_display():
	if timer_label:
		var minutes = int(game_time / 60.0)
		var seconds = int(game_time) % 60
		timer_label.text = "Time: %02d:%02d" % [minutes, seconds]

func update_speed_display():
	if speed_label and infinite_scroller:
		var speed = infinite_scroller.get_current_speed()
		speed_label.text = "Speed: %.0f" % speed

func update_distance_display():
	if distance_label and infinite_scroller:
		var distance = infinite_scroller.get_world_offset()
		distance_label.text = "Distance: %.0f" % distance

func update_level_display():
	if level_label and not infinite_scroller:
		level_label.text = level_name

func set_level_name(level_name_param: String):
	level_name = level_name_param
	update_level_display()

func show_game_over():
	# Create game over screen
	var game_over_panel = Panel.new()
	game_over_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	
	var game_over_label = Label.new()
	game_over_label.text = "Game Over!"
	game_over_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	game_over_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	game_over_label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	
	game_over_panel.add_child(game_over_label)
	add_child(game_over_panel)

func show_level_complete():
	# Create level complete screen
	var complete_panel = Panel.new()
	complete_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	
	var complete_label = Label.new()
	complete_label.text = "Level Complete!"
	complete_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	complete_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	complete_label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	
	complete_panel.add_child(complete_label)
	add_child(complete_panel) 