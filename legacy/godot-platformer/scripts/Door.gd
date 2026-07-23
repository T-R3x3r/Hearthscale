extends Area2D
class_name Door

@export var next_level_scene: PackedScene
@export var required_coins = 0
@export var is_locked = false
@export var door_id = ""

@onready var sprite = $Sprite2D
@onready var animation_player = $AnimationPlayer

var player = null
var is_open = false

func _ready():
	body_entered.connect(_on_body_entered)
	body_exited.connect(_on_body_exited)
	
	# Add to doors group
	add_to_group("doors")
	
	update_appearance()

func _on_body_entered(body):
	if body is Player:
		player = body
		check_door_requirements()

func _on_body_exited(body):
	if body == player:
		player = null

func check_door_requirements():
	if is_open:
		return
	
	if is_locked:
		# Check if player has required coins
		if player and player.has_method("get_coins"):
			var player_coins = player.get_coins()
			if player_coins >= required_coins:
				unlock_door()
			else:
				show_requirement_message()
		else:
			show_requirement_message()
	else:
		open_door()

func unlock_door():
	is_locked = false
	print("Door unlocked!")
	update_appearance()
	open_door()

func open_door():
	if is_open:
		return
	
	is_open = true
	print("Door opened!")
	
	# Play open animation
	if animation_player and animation_player.has_animation("open"):
		animation_player.play("open")
		await animation_player.animation_finished
	
	# Transition to next level
	if next_level_scene:
		get_tree().change_scene_to_packed(next_level_scene)
	else:
		print("No next level scene set!")

func show_requirement_message():
	print("Door requires " + str(required_coins) + " coins to unlock!")

func update_appearance():
	if sprite:
		if is_locked:
			sprite.modulate = Color.RED
		elif is_open:
			sprite.modulate = Color.GREEN
		else:
			sprite.modulate = Color.YELLOW

func set_locked(locked: bool):
	is_locked = locked
	update_appearance()

func set_required_coins(coins: int):
	required_coins = coins 