extends Node
class_name LevelManager

@export var next_level_scene: PackedScene
@export var restart_delay = 2.0

@onready var player = get_node_or_null("../Player")
@onready var camera = get_node_or_null("../Camera2D")

var coins_collected = 0
var total_coins = 0
var level_completed = false

func _ready():
	# Count total coins in the level
	total_coins = get_tree().get_nodes_in_group("collectibles").size()
	
	# Connect to player if it exists
	if player:
		# Player will call collect_item method directly
		pass
	
	# Set up level completion detection
	pass

func _on_node_added(_node):
	pass

func _on_player_collect_item(item_type: String, value: int):
	if item_type == "coin":
		coins_collected += value
		print("Coins collected: ", coins_collected, "/", total_coins)

func _on_collectible_collected():
	coins_collected += 1
	print("Coins collected: ", coins_collected, "/", total_coins)

func complete_level():
	if level_completed:
		return
	
	level_completed = true
	print("Level completed!")
	
	# Camera shake effect
	if camera and camera.has_method("shake"):
		camera.shake(0.5, 20.0)
	
	# Load next level after delay
	if next_level_scene:
		await get_tree().create_timer(restart_delay).timeout
		get_tree().change_scene_to_packed(next_level_scene)
	else:
		print("No next level scene set!")

func restart_level():
	print("Restarting level...")
	get_tree().reload_current_scene()

func _input(event):
	if event.is_action_pressed("restart"):
		restart_level() 